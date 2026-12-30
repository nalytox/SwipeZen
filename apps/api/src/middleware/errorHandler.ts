import type { ErrorRequestHandler, RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { logger } from '../lib/logger'

// Los de body-parser traen type y los del router son URIError. 412 y 416 los da send cuando no puede
// cumplir un If-Match o un Range del cliente. Otro 4xx es una falla nuestra.
function isBadRequest(err: unknown): boolean {
  return (
    err instanceof Error &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500 &&
    (err instanceof URIError || 'type' in err || err.status === 412 || err.status === 416)
  )
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError && err.code !== 'INTERNAL') return err
  return new AppError(isBadRequest(err) ? 'VALIDATION_ERROR' : 'INTERNAL')
}

export const notFoundHandler: RequestHandler = () => {
  throw new AppError('NOT_FOUND')
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  const error = toAppError(err)
  if (error.code === 'INTERNAL') logger.error({ err, method: req.method, path: req.path })
  if (res.headersSent) {
    // Express corta la conexión e imprime lo que recibe: el original puede traer datos personales.
    next(error)
    return
  }
  // El handler pudo dejar puestas las cabeceras de una descarga.
  res.removeHeader('Content-Disposition')
  res.removeHeader('Cache-Control')
  res.removeHeader('Content-Range')
  const { code, message, details } = error
  res.status(error.status).type('json').json({ error: { code, message, details } })
}
