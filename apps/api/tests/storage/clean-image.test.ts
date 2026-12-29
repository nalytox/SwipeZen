import { crc32, deflateSync } from 'node:zlib'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/lib/logger'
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

const tooLarge = {
  code: 'VALIDATION_ERROR',
  message:
    'La imagen es demasiado grande. Puede tener hasta 25 megapíxeles, o menos si tiene transparencia.',
}

const cannotOpen = {
  code: 'VALIDATION_ERROR',
  message: 'No pudimos abrir la imagen. Prueba con otra.',
}

function segment(marker: number, content: Buffer) {
  const head = Buffer.from([0xff, marker, 0, 0])
  head.writeUInt16BE(content.length + 2, 2)
  return Buffer.concat([head, content])
}

// Un solo bloque gris. Después de la primera, cada pasada afina un coeficiente sin cambiar nada.
function jpegWithScans(count: number) {
  const table = (id: number, symbol: number) =>
    segment(0xc4, Buffer.from([id, 1, ...Array<number>(15).fill(0), symbol]))
  const scan = (first: number, last: number, bits: number) =>
    Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, first, last, bits])), Buffer.from([0x7f])])
  const refinements = Array.from({ length: count - 1 }, (_, index) => {
    const low = 13 - Math.floor(index / 63)
    const coefficient = 1 + (index % 63)
    return scan(coefficient, coefficient, low === 13 ? 13 : ((low + 1) << 4) | low)
  })
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xdb, Buffer.from([0, ...Array<number>(64).fill(1)])),
    segment(0xc2, Buffer.from([8, 0, 8, 0, 8, 1, 1, 0x11, 0])),
    table(0, 0),
    table(0x10, 0),
    scan(0, 0, 0),
    ...refinements,
    Buffer.from([0xff, 0xd9]),
  ])
}

function pngChunk(type: string, content: Buffer) {
  const body = Buffer.concat([Buffer.from(type), content])
  const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(content.length)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

async function webpWithFrames(count: number) {
  const frames = await Promise.all(['red', 'blue'].map((color) => square(color)))
  const image = await sharp(frames, { join: { animated: true } })
    .webp()
    .toBuffer()
  const last = image.subarray(image.lastIndexOf('ANMF'))
  const result = Buffer.concat([image, ...Array<Buffer>(count - 2).fill(last)])
  result.writeUInt32LE(result.length - 8, 4)
  return result
}

function square(background: string) {
  return sharp({ create: { width: 20, height: 20, channels: 3, background } })
    .png()
    .toBuffer()
}

afterEach(() => {
  vi.restoreAllMocks()
})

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

  it('una con transparencia o de 16 bits ocupa más, y su tope es menor', async () => {
    const transparent = (side: number) =>
      sharp({
        create: {
          width: side,
          height: side,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
    // 4 canales de 1 byte: el tope queda en 18,75 megapíxeles. Con 2 bytes, en la mitad.
    await cleanImage(await transparent(4330).png().toBuffer())
    for (const image of [transparent(4331), transparent(3100).toColourspace('rgb16')]) {
      await expect(cleanImage(await image.png().toBuffer())).rejects.toMatchObject(tooLarge)
    }
  })

  it('con más da 400 sin abrirla', async () => {
    const image = await blank(5001, 5000)
    // Cortada: si se abriera antes de medirla, el error sería otro.
    for (const buffer of [image, image.subarray(0, 100)]) {
      await expect(cleanImage(buffer)).rejects.toMatchObject(tooLarge)
    }
  })

  it.each(FORMATS)('un %s cortado o con solo la cabecera da 400', async (format) => {
    const image = await twoHalves().toFormat(format).toBuffer()
    for (const buffer of [
      image.subarray(0, image.length - 30),
      sampleFile(format).subarray(0, 16),
    ]) {
      const warn = vi.spyOn(logger, 'warn')
      await expect(cleanImage(buffer)).rejects.toMatchObject(cannotOpen)
      expect(warn.mock.calls).toEqual([[{ err: expect.any(Error) }, expect.any(String)]])
      warn.mockRestore()
    }
  })

  describe('archivos chicos que cuesta mucho abrir', () => {
    it('un JPEG de 100 pasadas pasa y uno de 101 da 400', async () => {
      await cleanImage(jpegWithScans(100))
      await expect(cleanImage(jpegWithScans(101))).rejects.toMatchObject(cannotOpen)
    })

    it('no cuenta como pasada lo que se le parece dentro de los metadatos ni después del final', async () => {
      const image = jpegWithScans(100)
      const fake = Buffer.from('ffda0002'.repeat(200), 'hex')
      await cleanImage(
        Buffer.concat([
          image.subarray(0, 2),
          segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), fake])),
          segment(0xfe, fake),
          image.subarray(2),
          fake,
        ]),
      )
    })

    it('cuenta las pasadas aunque haya relleno entre ellas', async () => {
      const image = jpegWithScans(101)
      const parts: Buffer[] = []
      let from = 0
      for (
        let i = image.indexOf('ffda', 0, 'hex');
        i >= 0;
        i = image.indexOf('ffda', i + 2, 'hex')
      ) {
        parts.push(image.subarray(from, i), Buffer.from('ffffff', 'hex'))
        from = i
      }
      parts.push(image.subarray(from))
      await expect(cleanImage(Buffer.concat(parts))).rejects.toMatchObject(cannotOpen)
    })

    it('el texto comprimido de un PNG no se llega a descomprimir', async () => {
      const png = await square('red')
      const text = deflateSync(Buffer.alloc(7 * 1024 * 1024, 'a'))
      const bomb = Buffer.concat([
        png.subarray(0, 33),
        ...Array<Buffer>(20).fill(pngChunk('zTXt', Buffer.concat([Buffer.from('k\0\0'), text]))),
        ...Array<Buffer>(20).fill(
          pngChunk('iTXt', Buffer.concat([Buffer.from('k\0\x01\0\0\0'), text])),
        ),
        png.subarray(33),
      ])
      const before = process.resourceUsage().maxRSS
      expect(await cleanImage(bomb)).toEqual(await cleanImage(png))
      // Descomprimido son más de 2 GB; maxRSS viene en KB.
      expect(process.resourceUsage().maxRSS - before).toBeLessThan(200 * 1024)
    })

    it('un WebP de 1000 cuadros pasa y uno de 1001 da 400', async () => {
      await cleanImage(await webpWithFrames(1000))
      await expect(cleanImage(await webpWithFrames(1001))).rejects.toMatchObject(cannotOpen)
    })
  })

  describe('de a una', () => {
    it('abre una imagen a la vez, y una dañada no traba a las que siguen', async () => {
      const image = await square('red')
      let most = 0
      const onChange = () => {
        const { queue, process } = sharp.counters()
        most = Math.max(most, queue + process)
      }
      sharp.queue.on('change', onChange)
      const results = await Promise.allSettled(
        [image, image.subarray(0, 40), image, image].map((buffer) => cleanImage(buffer)),
      )
      sharp.queue.off('change', onChange)
      expect(results.map(({ status }) => status)).toEqual([
        'fulfilled',
        'rejected',
        'fulfilled',
        'fulfilled',
      ])
      expect(most).toBe(1)
    })

    it('no deja en memoria las que ya terminó', () => {
      expect(sharp.cache().items.max).toBe(0)
    })

    it('con 10 esperando, la siguiente da 429 enseguida, y al vaciarse vuelve a recibir', async () => {
      const image = await square('red')
      const accepted = Array.from({ length: 11 }, () => cleanImage(image))
      await expect(cleanImage(image)).rejects.toMatchObject({
        code: 'RATE_LIMITED',
        message: 'Hay muchas imágenes subiendo a la vez. Espera un momento e inténtalo de nuevo.',
      })
      await Promise.all(accepted)
      await cleanImage(image)
    })
  })
})
