import type { FileKind } from '@swipzen/shared/common'
import type { RequestHandler } from 'express'
import multer from 'multer'
import { AppError } from '../lib/errors'
import { cleanImage } from '../storage/cleanImage'
import { detectMime, FILE_RULES } from '../storage/fileRules'
import { currentUser } from './auth'
import { createRateLimit } from './rateLimit'

// Un solo contador para todos los tipos: gastan la misma memoria y el mismo disco.
const uploadRateLimit = createRateLimit(30, (req) => currentUser(req).id)

// El archivo se arma en memoria: sin esto, una cuenta podría ocupar 150 MB con subidas a medias.
const MAX_AT_ONCE = 3
const inProgress = new Map<string, number>()

const limitAtOnce: RequestHandler = (req, res, next) => {
  const { id } = currentUser(req)
  const count = inProgress.get(id) ?? 0
  if (count >= MAX_AT_ONCE) throw new AppError('RATE_LIMITED')
  inProgress.set(id, count + 1)
  res.once('close', () => {
    const left = inProgress.get(id)! - 1
    if (left > 0) inProgress.set(id, left)
    else inProgress.delete(id)
  })
  next()
}

export function upload(kind: FileKind): RequestHandler[] {
  const { mimes, maxBytes } = FILE_RULES[kind]
  const parse = multer({
    storage: multer.memoryStorage(),
    defParamCharset: 'utf8',
    // Sin fields: 0, un solo envío podría llenar la memoria con campos de texto.
    limits: { fileSize: maxBytes, files: 1, fields: 0 },
  }).single('file')

  return [
    uploadRateLimit,
    limitAtOnce,
    (req, res, next) => {
      parse(req, res, (err: unknown) => {
        if (!err) return next()
        // En memoria no hay disco que falle: cualquier otro error es un envío mal armado.
        const isTooLarge = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
        next(new AppError(isTooLarge ? 'FILE_TOO_LARGE' : 'VALIDATION_ERROR'))
      })
    },
    async (req, _res, next) => {
      if (!req.file) throw new AppError('VALIDATION_ERROR')
      const mime = detectMime(req.file.buffer)
      if (!mime || !mimes.includes(mime)) throw new AppError('UNSUPPORTED_FILE_TYPE')
      req.file.mimetype = mime
      if (mime.startsWith('image/')) {
        req.file.buffer = await cleanImage(req.file.buffer)
        req.file.size = req.file.buffer.length
      }
      next()
    },
  ]
}
