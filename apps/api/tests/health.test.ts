import { once } from 'node:events'
import { connect, createServer, type AddressInfo, type Socket } from 'node:net'
import type { Express } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

// Un proxy delante de Postgres, para cortar la red de verdad. Una conexión que queda muda no revive.
const links = new Set<{ client: Socket; muted: boolean }>()
let network: 'up' | 'muted' | 'down' = 'up'
let opened = 0
let queries = 0

const proxy = createServer((client) => {
  opened++
  if (network === 'down') return void client.destroy()
  const link = { client, muted: network === 'muted' }
  links.add(link)
  const url = new URL(realUrl)
  const db = connect(Number(url.port || 5432), url.hostname)
  client.on('data', (data) => {
    if (data.includes('SELECT 1')) queries++
    if (!link.muted) db.write(data)
  })
  db.on('data', (data) => void (link.muted || client.write(data)))
  client
    .on('error', () => {})
    .on('close', () => {
      links.delete(link)
      db.destroy()
    })
  db.on('error', () => {}).on('close', () => client.destroy())
})

const realUrl = process.env.DATABASE_URL!
let app: Express
let logger: typeof import('../src/lib/logger').logger
let prisma: typeof import('../src/lib/prisma').prisma

function setNetwork(state: typeof network) {
  network = state
  for (const link of links) {
    if (state === 'muted') link.muted = true
    if (state === 'down') link.client.destroy()
  }
}

const probe = () => request(app).get('/api/v1/health')
const probes = async (n: number) =>
  (await Promise.all(Array.from({ length: n }, probe))).map((res) => res.status)

beforeAll(async () => {
  await once(proxy.listen(0, '127.0.0.1'), 'listening')
  const url = new URL(realUrl)
  url.hostname = '127.0.0.1'
  url.port = String((proxy.address() as AddressInfo).port)
  // Antes de importar: la configuración lee el entorno una sola vez.
  process.env.DATABASE_URL = url.href
  app = (await import('../src/app')).createApp()
  ;({ logger } = await import('../src/lib/logger'))
  ;({ prisma } = await import('../src/lib/prisma'))
})

beforeEach(() => {
  setNetwork('up')
  opened = 0
  queries = 0
})

afterAll(async () => {
  await prisma.$disconnect()
  setNetwork('down')
  proxy.close()
})

it('con la base arriba responde 200 sin caché', async () => {
  const res = await probe()
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ status: 'ok' })
  expect(res.headers['cache-control']).toBe('no-store')
})

it('si la base se cae responde 503 sin decir por qué, y 200 cuando vuelve', async () => {
  expect((await probe()).status).toBe(200)
  const warned = vi.spyOn(logger, 'warn')
  setNetwork('down')
  // La conexión libre se corta fuera de una petición: no puede botar el proceso.
  await vi.waitFor(() => expect(warned).toHaveBeenCalledOnce())
  // El error de pg trae el usuario, el host y la clave de sesión de la conexión.
  expect(warned.mock.calls[0]![0]).toEqual({ reason: expect.any(String) })

  const logged = vi.spyOn(logger, 'error')
  const res = await probe()
  expect(res.status).toBe(503)
  expect(res.body).toEqual({ error: { code: 'INTERNAL', message: expect.any(String) } })
  expect(res.text).not.toMatch(/postgres|ECONN|terminated/i)
  expect(logged).toHaveBeenCalledOnce()

  setNetwork('up')
  expect((await probe()).status).toBe(200)
})

it('si la red queda muda responde 503 a tiempo, no deja conexiones y se recupera', async () => {
  expect((await probe()).status).toBe(200)
  setNetwork('muted')
  // El primer grupo usa la conexión que ya estaba abierta; el segundo no alcanza a conectarse.
  for (let round = 0; round < 2; round++) {
    const start = Date.now()
    expect(new Set(await probes(5))).toEqual(new Set([503]))
    expect(Date.now() - start).toBeLessThan(3000)
    await vi.waitFor(() => expect(links.size).toBe(0))
  }

  setNetwork('up')
  expect((await probe()).status).toBe(200)
  expect(await prisma.user.count()).toBeGreaterThanOrEqual(0)
}, 10_000)

it('muchos sondeos a la vez comparten la conexión y la consulta', async () => {
  setNetwork('down')
  await vi.waitFor(() => expect(links.size).toBe(0))
  setNetwork('up')
  expect(new Set(await probes(50))).toEqual(new Set([200]))
  expect(opened).toBe(1)
  expect(queries).toBeGreaterThan(0)
  expect(queries).toBeLessThan(50)
})
