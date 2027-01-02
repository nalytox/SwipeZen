import path from 'node:path'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express'
import helmet from 'helmet'
import pg from 'pg'
import { env } from './config/env'
import { AppError } from './lib/errors'
import { logger } from './lib/logger'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { createApiRouter } from './routes'

// Una conexión propia: si la red queda muda, los sondeos no gastan las del resto de la API.
// query_timeout no va en el pool de Prisma: una transacción cortada volvería abierta al pool.
const healthPool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 1,
  connectionTimeoutMillis: 1500,
  query_timeout: 1500,
})
// Sin esto, un corte con la conexión libre botaría el proceso. El error completo trae al cliente de pg.
healthPool.on('error', ({ message }) =>
  logger.warn({ reason: message }, 'Se cortó la conexión de los sondeos'),
)

let ping: Promise<unknown> | undefined

// La ruta es pública: los sondeos simultáneos comparten la consulta en curso.
function pingDatabase(): Promise<unknown> {
  ping ??= healthPool.query('SELECT 1').finally(() => {
    ping = undefined
  })
  return ping
}

const health: RequestHandler = async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    await pingDatabase()
    res.json({ status: 'ok' })
  } catch (err) {
    logger.error({ err }, 'La base no responde')
    // 503 y no 500: la API está bien y el servicio de alojamiento puede reintentar.
    const { code, message } = new AppError('INTERNAL')
    res.status(503).json({ error: { code, message } })
  }
}

function serveWeb(app: Express, dir: string): void {
  // Un archivo de una versión anterior da 404: con index.html el navegador leería HTML como script.
  app.use(
    '/assets',
    express.static(path.join(dir, 'assets'), { maxAge: '1y', immutable: true, redirect: false }),
    notFoundHandler,
  )
  app.use(express.static(dir, { index: false }))
  // Cualquier otra ruta es una pantalla y la resuelve vue-router.
  const sendApp: RequestHandler = (_req, res) => {
    res.sendFile('index.html', { root: dir, headers: { 'Cache-Control': 'no-cache' } })
  }
  app.get('/{*path}', sendApp)
  // También lo es una dirección con un % mal copiado, que Express no alcanza a leer.
  const onUnreadablePath: ErrorRequestHandler = (error, req, res, next) => {
    const isScreen = req.method === 'GET' && !/^\/(api|assets)(\/|$)/i.test(req.path)
    if (error instanceof URIError && isScreen) return sendApp(req, res, next)
    next(error)
  }
  app.use(onUnreadablePath)
}

export function createApp({
  authRateLimit = env.authRateLimit,
  trustProxyHops = env.trustProxyHops,
  webDistDir = env.webDistDir,
}: { authRateLimit?: number; trustProxyHops?: number; webDistDir?: string } = {}): Express {
  const app = express()
  app.set('trust proxy', trustProxyHops)
  app.use(
    helmet({
      contentSecurityPolicy: {
        // La foto del candidato pide sesión: la web la baja y la muestra desde un blob:.
        directives: { 'img-src': ["'self'", 'data:', 'blob:'] },
      },
    }),
  )
  app.use(
    cors({
      origin: env.webOrigins,
      credentials: true,
      // Trae el nombre original de un CV; sin esto el navegador se lo oculta a la web.
      exposedHeaders: ['Content-Disposition'],
    }),
  )
  app.use(cookieParser())
  // La web no comprime lo que envía. Sin inflate, un body comprimido se rechaza sin abrirlo.
  app.use(express.json({ inflate: false }))
  app.get('/api/v1/health', health)
  app.use('/api/v1', createApiRouter({ authRateLimit }))
  app.use('/api', notFoundHandler)
  if (webDistDir) serveWeb(app, webDistDir)
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
