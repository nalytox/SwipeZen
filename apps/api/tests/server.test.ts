import { once } from 'node:events'
import { createServer, type RequestListener, type Server } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '../src/config/env'

type Listen = (port: number, done: (error?: Error) => void) => Server

const listen = vi.hoisted(() => vi.fn<Listen>())
vi.mock('../src/app', () => ({ createApp: () => ({ listen }) }))

async function startServer() {
  const { logger } = await import('../src/lib/logger')
  const info = vi.spyOn(logger, 'info')
  await import('../src/server')
  return info
}

const SIGNALS = ['SIGTERM', 'SIGINT'] as const

describe('server', () => {
  let before: Map<string, NodeJS.SignalsListener[]>

  beforeEach(() => {
    vi.resetModules()
    before = new Map(SIGNALS.map((signal) => [signal, process.listeners(signal)]))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    for (const signal of SIGNALS) {
      for (const listener of process.listeners(signal)) {
        if (!before.get(signal)!.includes(listener)) process.off(signal, listener)
      }
    }
  })

  it('al quedar escuchando informa NODE_ENV y el puerto', async () => {
    listen.mockImplementation((_port, done) => {
      done()
      return createServer()
    })
    const info = await startServer()
    expect(listen).toHaveBeenCalledWith(env.port, expect.any(Function))
    expect(info.mock.calls).toEqual([[{ nodeEnv: 'test', port: env.port }, 'API lista']])
  })

  it('con el puerto ocupado se cae en vez de decir que está lista', async () => {
    listen.mockImplementation((_port, done) => {
      done(new Error('EADDRINUSE'))
      return createServer()
    })
    await expect(startServer()).rejects.toThrow('EADDRINUSE')
  })

  describe('al recibir una señal de cierre', () => {
    let server: Server
    let url: string

    // El servidor es real y solo se simula la salida del proceso.
    async function listenWith(handler: RequestListener) {
      server = createServer(handler)
      listen.mockImplementation((_port, done) => server.listen(0, '127.0.0.1', done))
      const exit = vi.spyOn(process, 'exit').mockReturnValue(undefined as never)
      await startServer()
      if (!server.listening) await once(server, 'listening')
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      const { prisma } = await import('../src/lib/prisma')
      const disconnect = vi.spyOn(prisma, '$disconnect').mockResolvedValue()
      return { exit, disconnect }
    }

    afterEach(() => {
      server.closeAllConnections()
      server.close()
    })

    it.each(SIGNALS)('%s deja terminar la petición, cierra Prisma y sale con 0', async (signal) => {
      let finish = () => {}
      const { exit, disconnect } = await listenWith((_req, res) => {
        finish = () => res.end('completa')
      })
      const arrived = once(server, 'request')
      const response = fetch(url)
      await arrived

      process.emit(signal, signal)
      await expect(fetch(url)).rejects.toThrow()
      expect(disconnect).not.toHaveBeenCalled()
      expect(exit).not.toHaveBeenCalled()

      finish()
      expect(await (await response).text()).toBe('completa')
      // Menos que los 5 s que Node deja abierta una conexión sin uso.
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0), { timeout: 2000 })
      expect(disconnect).toHaveBeenCalledOnce()
    })

    it('no espera una conexión abierta que no pidió nada', async () => {
      const { exit } = await listenWith((_req, res) => res.end())
      const accepted = once(server, 'connection')
      const socket = connect((server.address() as AddressInfo).port, '127.0.0.1')
      await accepted
      process.emit('SIGTERM', 'SIGTERM')
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0), { timeout: 2000 })
      socket.destroy()
    })

    it('si una petición no termina, sale con 1 a los 8 segundos', async () => {
      const { exit } = await listenWith(() => {})
      const arrived = once(server, 'request')
      const response = fetch(url).catch(() => undefined)
      await arrived

      vi.useFakeTimers({ toFake: ['setTimeout'] })
      process.emit('SIGTERM', 'SIGTERM')
      vi.advanceTimersByTime(7999)
      expect(exit).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(exit).toHaveBeenCalledWith(1)

      server.closeAllConnections()
      await response
    })

    it('si Prisma no cierra bien, sale con 1', async () => {
      const { exit, disconnect } = await listenWith((_req, res) => res.end())
      disconnect.mockRejectedValue(new Error('sin conexión'))
      process.emit('SIGTERM', 'SIGTERM')
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1))
    })
  })
})
