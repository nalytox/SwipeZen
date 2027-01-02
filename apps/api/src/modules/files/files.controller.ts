import { pipeline, Readable } from 'node:stream'
import type { NextFunction, Request, Response } from 'express'
import { openFile } from './files.service'

export async function downloadFile(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { file, isPublic, stream } = await openFile(req.params.id, req.user)
  // Quien canceló mientras llegaba el archivo: con Node 24, pipeline falla y no cierra el stream.
  if (res.destroyed && stream instanceof Readable) {
    stream.destroy()
    return
  }
  // helmet manda same-origin, y así la web no podría mostrar un logo.
  if (isPublic) res.set('Cross-Origin-Resource-Policy', 'cross-origin')
  else res.set('Cache-Control', 'private, no-store')
  if (file.kind === 'CV') res.attachment(file.originalName)
  else res.set('Content-Disposition', 'inline')
  // Después de attachment, que pone el tipo según la extensión del nombre.
  res.set({ 'Content-Type': file.mime, 'Content-Length': String(file.size) })
  pipeline(stream, res, (err) => {
    // Un cliente que cancela la descarga no es un error de la API.
    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') next(err)
  })
}
