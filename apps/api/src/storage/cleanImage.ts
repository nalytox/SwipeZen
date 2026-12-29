import sharp from 'sharp'
import { AppError } from '../lib/errors'
import { logger } from '../lib/logger'
import { isTooHeavy, withoutPngText } from './heavyImages'

// Una imagen de pocos KB puede ocupar gigas al abrirla. Con 25 cabe la foto de un teléfono.
const MAX_MEGAPIXELS = 25
// Lo que ocupa abierta una foto normal de ese tamaño: 3 canales de 1 byte. Con transparencia o 16
// bits, la misma cantidad de píxeles ocupa varias veces más y bota una API de 512 MB.
const MAX_OPEN_BYTES = MAX_MEGAPIXELS * 1_000_000 * 3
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
    const { width, height, channels, depth } = await image.metadata()
    const pixels = width * height
    const openBytes = pixels * channels * (depth === 'ushort' ? 2 : 1)
    if (pixels > MAX_MEGAPIXELS * 1_000_000 || openBytes > MAX_OPEN_BYTES) {
      throw new AppError('VALIDATION_ERROR', {
        message: `La imagen es demasiado grande. Puede tener hasta ${MAX_MEGAPIXELS} megapíxeles, o menos si tiene transparencia.`,
      })
    }
    // Con el esfuerzo normal, un WebP grande tarda más del doble y pesa casi lo mismo. force: false
    // deja los demás formatos como vienen.
    return await image.autoOrient().webp({ effort: 2, force: false }).toBuffer()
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
