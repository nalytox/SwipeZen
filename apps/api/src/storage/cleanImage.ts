import sharp from 'sharp'
import { AppError } from '../lib/errors'

// Una imagen de pocos KB puede ocupar gigas al abrirla. Con 25 cabe la foto de un teléfono.
const MAX_MEGAPIXELS = 25

// Quita los metadatos, que pueden decir dónde se tomó la foto. Uno de ellos es cómo girarla, así que
// primero la endereza. sharp guarda sin metadatos, en el mismo formato, y solo el primer cuadro.
export async function cleanImage(buffer: Buffer): Promise<Buffer> {
  try {
    // El tope propio va antes de abrirla. Las advertencias de sharp las dan también fotos sanas.
    const image = sharp(buffer, { limitInputPixels: false, failOn: 'error' })
    const { width, height } = await image.metadata()
    if (width * height > MAX_MEGAPIXELS * 1_000_000) {
      throw new AppError('VALIDATION_ERROR', {
        message: `La imagen puede tener hasta ${MAX_MEGAPIXELS} megapíxeles. Prueba con una más chica.`,
      })
    }
    return await image.autoOrient().toBuffer()
  } catch (err) {
    if (err instanceof AppError) throw err
    throw new AppError('VALIDATION_ERROR', {
      message: 'No pudimos abrir la imagen. Prueba con otra.',
    })
  }
}
