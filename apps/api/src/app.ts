import path from 'node:path'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express, type RequestHandler } from 'express'
import helmet from 'helmet'
import { env } from './config/env'
import { AppError } from './lib/errors'
import { logger } from './lib/logger'
import { prisma } from './lib/prisma'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { createApiRouter } from './routes'

const HEALTH_LIMIT_MS = 3000

let ping: Promise<unknown> | undefined

async function pingDatabase(): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('La base no respondió a tiempo')), HEALTH_LIMIT_MS)
  })
  // El límite no cancela la consulta: con una por sondeo, una base colgada agotaría las conexiones.
  ping ??= prisma.$queryRaw`SELECT 1`.finally(() => {
    ping = undefined
  })
  try {
    await Promise.race([ping, limit])
  } finally {
    clearTimeout(timer)
  }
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
  app.get('/{*path}', (_req, res) => {
    res.sendFile('index.html', { root: dir, headers: { 'Cache-Control': 'no-cache' } })
  })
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
