import { createApp } from './app'
import { env } from './config/env'
import { logger } from './lib/logger'
import { prisma } from './lib/prisma'

// Docker mata el proceso a los 10 segundos: hay que salir antes.
const SHUTDOWN_LIMIT_MS = 8000

const server = createApp().listen(env.port, (error) => {
  // Express 5 también llama aquí si no pudo tomar el puerto.
  if (error) throw error
  logger.info({ nodeEnv: env.nodeEnv, port: env.port }, 'API lista')
})

let activeRequests = 0
let closing = false

server.on('request', (_req, res) => {
  activeRequests++
  res.once('close', () => {
    activeRequests--
    closeUnusedConnections()
  })
})

// server.close() espera también las conexiones que el navegador deja abiertas sin pedir nada.
function closeUnusedConnections(): void {
  if (closing && activeRequests === 0) server.closeAllConnections()
}

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info({ signal }, 'Cerrando la API')
  setTimeout(() => {
    logger.error('Quedaron peticiones sin terminar')
    process.exit(1)
  }, SHUTDOWN_LIMIT_MS).unref()
  try {
    closing = true
    const closed = new Promise((resolve) => server.close(resolve))
    closeUnusedConnections()
    await closed
    await prisma.$disconnect()
    process.exit(0)
  } catch (err) {
    logger.error({ err }, 'Falló el cierre de la API')
    process.exit(1)
  }
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, shutdown)
