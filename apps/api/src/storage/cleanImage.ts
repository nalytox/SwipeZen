import sharp, { type Metadata } from 'sharp'
import { AppError } from '../lib/errors'
import { logger } from '../lib/logger'
import { isTooHeavy, withoutPngText } from './heavyImages'

// Una imagen de pocos KB puede ocupar gigas al abrirla. Con 25 cabe la foto de un teléfono.
const MAX_MEGAPIXELS = 25
// Lo que ocupa abierta una foto normal de ese tamaño: 3 canales de 1 byte. Con 4 canales (con
// transparencia o CMYK) o 16 bits, la misma cantidad de píxeles ocupa más.
const MAX_OPEN_MEGABYTES = MAX_MEGAPIXELS * 3
// Volver a comprimir un WebP usa mucha más memoria que abrirlo, sobre todo su transparencia: con 25
// megapíxeles, o con 18 y transparencia, pasa de 400 MB. Ninguna opción de sharp lo baja lo suficiente.
// Caben una foto de 4032x3024 y un logo de 2048x2048.
const MAX_WEBP_MEGAPIXELS = 12.5
const MAX_TRANSPARENT_WEBP_MEGAPIXELS = 4.2
// El máximo por lado de un WebP. Los megapíxeles no bastan: una fila de 25 millones ocupa más de 1 GB.
const MAX_SIDE = 16_383
const MAX_WAITING = 10

// sharp guarda lo que abrió por si se repite: con cada foto quedaban unos 150 MB sin soltar.
sharp.cache(false)

let pending = 0
let last: Promise<unknown> = Promise.resolve()

// Abrir una imagen ocupa cientos de MB y uno de los pocos hilos que también revisan contraseñas.
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  if (pending > MAX_WAITING) {
    throw new AppError('RATE_LIMITED', {
      message: 'Hay muchas imágenes subiendo a la vez. Espera un momento e inténtalo de nuevo.',
    })
  }
  pending++
  const result = last.then(work).finally(() => pending--)
  // Una que falla no puede trabar a las que siguen.
  last = result.catch(() => {})
  return result
}

function maxMegapixels({ format, hasAlpha, channels, depth }: Metadata): number {
  if (format === 'webp') return hasAlpha ? MAX_TRANSPARENT_WEBP_MEGAPIXELS : MAX_WEBP_MEGAPIXELS
  const bytesPerPixel = channels * (depth === 'ushort' ? 2 : 1)
  return Math.min(MAX_MEGAPIXELS, MAX_OPEN_MEGABYTES / bytesPerPixel)
}

function cannotOpen(): AppError {
  return new AppError('VALIDATION_ERROR', {
    message: 'No pudimos abrir la imagen. Prueba con otra.',
  })
}

// Quita los metadatos, que pueden decir dónde se tomó la foto. Uno de ellos es cómo girarla, así que
// primero la endereza. sharp guarda sin metadatos, en el mismo formato, y solo el primer cuadro.
async function open(buffer: Buffer): Promise<Buffer> {
  try {
    // El tope propio va antes de abrirla. Las advertencias de sharp las dan también fotos sanas.
    const image = sharp(withoutPngText(buffer), { limitInputPixels: false, failOn: 'error' })
    const metadata = await image.metadata()
    const max = maxMegapixels(metadata)
    const { width, height } = metadata
    if (Math.max(width, height) > MAX_SIDE || width * height > max * 1_000_000) {
      throw new AppError('VALIDATION_ERROR', {
        message: `La imagen es demasiado grande. Una de este tipo puede tener hasta ${Math.floor(max)} megapíxeles.`,
      })
    }
    // Con el esfuerzo normal, un WebP grande tarda más del doble y pesa casi lo mismo. Optimizar el
    // JPEG lo guarda entero en memoria, hasta 140 MB más, para que pese un poco menos. force: false
    // deja cada formato como viene.
    return await image
      .autoOrient()
      .webp({ effort: 2, force: false })
      .jpeg({ optimiseCoding: false, force: false })
      .toBuffer()
  } catch (err) {
    if (err instanceof AppError) throw err
    logger.warn({ err }, 'No se pudo abrir una imagen subida')
    throw cannotOpen()
  }
}

export async function cleanImage(buffer: Buffer): Promise<Buffer> {
  if (isTooHeavy(buffer)) throw cannotOpen()
  return oneAtATime(() => open(buffer))
}
