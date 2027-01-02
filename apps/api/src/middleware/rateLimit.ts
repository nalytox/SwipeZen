import { rateLimit } from 'express-rate-limit'
import type { Request, RequestHandler } from 'express'
import { AppError } from '../lib/errors'

const WINDOW_MS = 15 * 60 * 1000

// Sin keyOf cuenta por IP.
export function createRateLimit(limit: number, keyOf?: (req: Request) => string): RequestHandler {
  return rateLimit({
    ...(keyOf && { keyGenerator: keyOf }),
    windowMs: WINDOW_MS,
    limit,
    // Con las cabeceras, quien comparte la IP vería cuándo refresca otra persona (D-024).
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError('RATE_LIMITED')),
  })
}
