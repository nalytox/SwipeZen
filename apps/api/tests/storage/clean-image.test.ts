import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { cleanImage } from '../../src/storage/cleanImage'
import { sampleFile } from '../helpers/factories'

const FORMATS = ['jpeg', 'png', 'webp'] as const
const RED = [255, 0, 0]
const BLUE = [0, 0, 255]

// Mitad izquierda roja y mitad derecha azul.
function twoHalves() {
  const half = (background: string) => ({
    create: { width: 40, height: 40, channels: 3 as const, background },
  })
  return sharp({ create: { width: 80, height: 40, channels: 3, background: 'blue' } }).composite([
    { input: half('red'), left: 0, top: 0 },
  ])
}

async function colorAt(image: Buffer, left: number, top: number) {
  const pixel = await sharp(image).extract({ left, top, width: 1, height: 1 }).raw().toBuffer()
  return [...pixel].slice(0, 3)
}

function expectColor(actual: number[], expected: number[]) {
  actual.forEach((channel, index) => {
    expect(Math.abs(channel - expected[index]!)).toBeLessThan(10)
  })
}

function blank(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: 'teal' } })
    .png()
    .toBuffer()
}

describe('cleanImage', () => {
  it.each(FORMATS)('un %s pierde la ubicación y queda derecho, en su formato', async (format) => {
    const phonePhoto = await twoHalves()
      .withMetadata({ orientation: 6 })
      .withExifMerge({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '33/1 26/1 0/1' } })
      .toFormat(format, { quality: 100 })
      .toBuffer()
    const before = await sharp(phonePhoto).metadata()
    expect(before.exif).toBeDefined()
    expect(before.orientation).toBe(6)

    const clean = await cleanImage(phonePhoto)
    const after = await sharp(clean).metadata()
    expect(after).toMatchObject({ format, width: 40, height: 80 })
    expect(after.exif).toBeUndefined()
    expect(after.orientation).toBeUndefined()
    // Con orientación 6, el lado izquierdo del archivo es la parte de arriba de la foto.
    expectColor(await colorAt(clean, 20, 10), RED)
    expectColor(await colorAt(clean, 20, 70), BLUE)
  })

  it('una animación queda en su primer cuadro', async () => {
    const frames = await Promise.all(
      ['red', 'blue'].map((background) =>
        sharp({ create: { width: 20, height: 20, channels: 3, background } })
          .png()
          .toBuffer(),
      ),
    )
    const animated = await sharp(frames, { join: { animated: true } })
      .webp({ loop: 0, delay: [100, 100], lossless: true })
      .toBuffer()
    expect((await sharp(animated).metadata()).pages).toBe(2)
    const clean = await cleanImage(animated)
    const { pages, width, height } = await sharp(clean).metadata()
    expect({ pages, width, height }).toEqual({ pages: undefined, width: 20, height: 20 })
    expectColor(await colorAt(clean, 10, 10), RED)
  })

  it('con 25 megapíxeles justos pasa', async () => {
    const { width, height } = await sharp(await cleanImage(await blank(5000, 5000))).metadata()
    expect([width, height]).toEqual([5000, 5000])
  })

  it('con más da 400 sin abrirla', async () => {
    const image = await blank(5001, 5000)
    // Cortada: si se abriera antes de medirla, el error sería otro.
    for (const buffer of [image, image.subarray(0, 100)]) {
      await expect(cleanImage(buffer)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'La imagen puede tener hasta 25 megapíxeles. Prueba con una más chica.',
      })
    }
  })

  it.each(FORMATS)('un %s cortado o con solo la cabecera da 400', async (format) => {
    const image = await twoHalves().toFormat(format).toBuffer()
    for (const buffer of [
      image.subarray(0, image.length - 30),
      sampleFile(format).subarray(0, 16),
    ]) {
      await expect(cleanImage(buffer)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'No pudimos abrir la imagen. Prueba con otra.',
      })
    }
  })
})
