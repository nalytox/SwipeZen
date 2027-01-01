import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app'
import { logger } from '../src/lib/logger'
import { prisma } from '../src/lib/prisma'
import { testApp } from './helpers/app'

const HASHED = '/assets/index-abc123.js'
const INDEX = '<!doctype html><title>SwipeZen</title>'

let dist: string

beforeAll(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'swipzen-web-'))
  mkdirSync(path.join(dist, 'assets'))
  writeFileSync(path.join(dist, 'index.html'), INDEX)
  writeFileSync(path.join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  writeFileSync(path.join(dist, HASHED), 'export {}')
})

afterAll(() => rmSync(dist, { recursive: true, force: true }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const webApp = () => createApp({ webDistDir: dist })

describe('web compilada', () => {
  it.each(['/', '/candidato/ofertas/123?sueldo=1', '/recuperar?token=abc'])(
    '%s entrega index.html, que siempre se vuelve a pedir',
    async (url) => {
      const res = await request(webApp()).get(url)
      expect(res.status).toBe(200)
      expect(res.text).toBe(INDEX)
      expect(res.headers['content-type']).toContain('text/html')
      expect(res.headers['cache-control']).toBe('no-cache')
    },
  )

  it('un archivo con hash queda guardado un año', async () => {
    const res = await request(webApp()).get(HASHED)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('javascript')
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
  })

  it('un archivo sin hash no queda guardado', async () => {
    const res = await request(webApp()).get('/favicon.svg')
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('public, max-age=0')
  })

  it.each([
    '/api',
    '/api/v1/nada',
    '/API/v1/nada',
    '/api/v2/jobs',
    '/assets/index-viejo.js',
    '/assets/',
    '/assets',
  ])('%s da 404 con el formato de C-02 y no index.html', async (url) => {
    const res = await request(webApp()).get(url)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.headers['cache-control']).toBeUndefined()
  })

  it('un POST a una pantalla da 404', async () => {
    expect((await request(webApp()).post('/candidato')).status).toBe(404)
  })

  it('no entrega archivos de afuera de la carpeta', async () => {
    const res = await request(webApp()).get('/assets/..%2f..%2f..%2fetc%2fpasswd')
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.text).not.toContain('root:')
  })

  it('sin la carpeta, como en desarrollo, la API no entrega la web', async () => {
    expect((await request(testApp()).get('/')).status).toBe(404)
  })
})

describe('Content-Security-Policy', () => {
  it('permite mostrar la foto, que llega como blob:, y no abre los scripts', async () => {
    const res = await request(webApp()).get('/')
    const directives = String(res.headers['content-security-policy']).split(';')
    expect(directives).toContain("img-src 'self' data: blob:")
    expect(directives).toContain("script-src 'self'")
    expect(directives).toContain('upgrade-insecure-requests')
  })
})

describe('GET /api/v1/health', () => {
  it('con la base arriba responde 200 sin caché', async () => {
    const res = await request(testApp()).get('/api/v1/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: 'ok' })
    expect(res.headers['cache-control']).toBe('no-store')
  })

  it('con la base caída responde 503 sin decir por qué', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('usuario:clave@base'))
    const logged = vi.spyOn(logger, 'error')
    const res = await request(testApp()).get('/api/v1/health')
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: expect.any(String) } })
    expect(res.text).not.toContain('clave')
    expect(logged).toHaveBeenCalledOnce()
  })

  it('con la base colgada responde 503 a los 3 segundos, sin acumular consultas', async () => {
    let answer = () => {}
    const pending = new Promise<void>((resolve) => (answer = resolve))
    const query = vi.spyOn(prisma, '$queryRaw')
    query.mockReturnValue(pending as ReturnType<typeof prisma.$queryRaw>)
    const app = testApp()
    const probe = () => request(app).get('/api/v1/health')

    const start = Date.now()
    const together = await Promise.all([probe(), probe(), probe()])
    expect(together.map((res) => res.status)).toEqual([503, 503, 503])
    expect(Date.now() - start).toBeGreaterThanOrEqual(2900)
    expect((await probe()).status).toBe(503)
    expect(query).toHaveBeenCalledOnce()

    answer()
    query.mockRestore()
    expect((await probe()).status).toBe(200)
  }, 10_000)
})

describe('límite por IP detrás de un proxy', () => {
  // La última IP de la cabecera la escribe el proxy; las anteriores las pudo inventar el cliente.
  function login(app: ReturnType<typeof createApp>, forwardedFor: string) {
    return request(app).post('/api/v1/auth/login').set('X-Forwarded-For', forwardedFor).send({})
  }

  it('con un proxy, cada persona tiene su propio límite', async () => {
    const app = createApp({ authRateLimit: 1, trustProxyHops: 1 })
    expect((await login(app, '203.0.113.1')).status).toBe(400)
    expect((await login(app, '203.0.113.1')).status).toBe(429)
    expect((await login(app, '203.0.113.2')).status).toBe(400)
  })

  it('inventar una IP delante de la que pone el proxy no salta el límite', async () => {
    const app = createApp({ authRateLimit: 1, trustProxyHops: 1 })
    expect((await login(app, '198.51.100.1, 203.0.113.1')).status).toBe(400)
    expect((await login(app, '198.51.100.2, 203.0.113.1')).status).toBe(429)
  })

  it('por defecto no se cree la cabecera', async () => {
    const app = createApp({ authRateLimit: 1 })
    expect((await login(app, '203.0.113.1')).status).toBe(400)
    expect((await login(app, '203.0.113.2')).status).toBe(429)
  })
})
