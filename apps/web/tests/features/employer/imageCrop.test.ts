import type { ImageShape } from '@swipzen/shared/common'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cropArea,
  cropPhoto,
  freeAxis,
  IMAGE_RATIO,
  shapeFor,
  type Size,
} from '../../../src/features/employer/profile/imageCrop'

const size = (width: number, height: number): Size => ({ width, height })

const PHOTOS: [name: string, photo: Size, shape: ImageShape][] = [
  ['9:16', size(1080, 1920), 'SQUARE'],
  ['1:1', size(800, 800), 'SQUARE'],
  ['4:3', size(4032, 3024), 'SQUARE'],
  ['justo antes de √3', size(1732, 1000), 'SQUARE'],
  ['justo después de √3', size(1733, 1000), 'WIDE'],
  ['16:9', size(1920, 1080), 'WIDE'],
  ['3:1', size(1368, 456), 'WIDE'],
  ['8:1', size(4000, 500), 'WIDE'],
]
const SHAPES: ImageShape[] = ['WIDE', 'SQUARE']

describe('shapeFor', () => {
  it.each(PHOTOS)('elige la forma de una foto de %s', (_name, photo, shape) => {
    expect(shapeFor(photo)).toBe(shape)
  })

  it.each(PHOTOS)('con una foto de %s, la otra forma descarta más', (_name, photo, shape) => {
    const kept = (candidate: ImageShape) => {
      const { width, height } = cropArea(photo, candidate, 0)
      return width * height
    }
    expect(kept(shape)).toBe(Math.max(...SHAPES.map(kept)))
  })
})

describe('freeAxis', () => {
  it.each([
    ['sobra a lo ancho', size(4000, 500), 'WIDE', 'x'],
    ['sobra a lo ancho', size(1200, 900), 'SQUARE', 'x'],
    ['sobra a lo alto', size(1200, 900), 'WIDE', 'y'],
    ['sobra a lo alto', size(1080, 1920), 'SQUARE', 'y'],
    ['no sobra nada', size(1368, 456), 'WIDE', null],
    ['no sobra nada', size(800, 800), 'SQUARE', null],
    ['sobran unos píxeles que nadie vería moverse', size(1370, 456), 'WIDE', null],
  ] as const)('%s: %o en %s', (_name, photo, shape, axis) => {
    expect(freeAxis(photo, shape)).toBe(axis)
  })
})

describe('cropArea', () => {
  it('va de un borde al otro por el lado que sobra', () => {
    const photo = size(1200, 900)

    expect(cropArea(photo, 'WIDE', 0)).toEqual({ x: 0, y: 0, width: 1200, height: 400 })
    expect(cropArea(photo, 'WIDE', 0.5)).toEqual({ x: 0, y: 250, width: 1200, height: 400 })
    expect(cropArea(photo, 'WIDE', 1)).toEqual({ x: 0, y: 500, width: 1200, height: 400 })

    expect(cropArea(photo, 'SQUARE', 0)).toEqual({ x: 0, y: 0, width: 900, height: 900 })
    expect(cropArea(photo, 'SQUARE', 0.5)).toEqual({ x: 150, y: 0, width: 900, height: 900 })
    expect(cropArea(photo, 'SQUARE', 1)).toEqual({ x: 300, y: 0, width: 900, height: 900 })
  })

  it.each(PHOTOS)(
    'de una foto de %s no sale nunca, y siempre tiene la proporción',
    (_name, photo) => {
      for (const shape of SHAPES) {
        for (const position of [0, 0.5, 1]) {
          const { x, y, width, height } = cropArea(photo, shape, position)

          expect(width / height).toBeCloseTo(IMAGE_RATIO[shape], 10)
          expect(Math.min(x, y)).toBeGreaterThanOrEqual(0)
          expect(x + width).toBeLessThanOrEqual(photo.width)
          expect(y + height).toBeLessThanOrEqual(photo.height)
          // As large as it can be: one of its sides is a whole side of the photo.
          expect(width === photo.width || height === photo.height).toBe(true)
        }
      }
    },
  )
})

describe('cropPhoto', () => {
  // jsdom has a canvas that cannot draw.
  const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }
  const toBlob = vi.fn()
  const photo = (width: number, height: number): ImageBitmap => ({ width, height, close: vi.fn() })

  beforeEach(() => {
    vi.resetAllMocks()
    toBlob.mockImplementation((done: BlobCallback, type: string) => done(new Blob(['x'], { type })))
    Object.assign(HTMLCanvasElement.prototype, { getContext: () => context, toBlob })
  })

  it.each([
    ['una horizontal grande baja a 1368 × 456', photo(4032, 3024), 'WIDE', 1368, 456],
    ['una cuadrada grande baja a 570 × 570', photo(4032, 3024), 'SQUARE', 570, 570],
    ['una horizontal chica no se agranda', photo(600, 400), 'WIDE', 600, 200],
    ['una cuadrada chica no se agranda', photo(600, 400), 'SQUARE', 400, 400],
    ['una de un píxel también sale', photo(1, 1), 'WIDE', 1, 1],
  ] as const)('%s', async (_name, source, shape, width, height) => {
    await cropPhoto(source, shape, 0.25)

    const { x, y, ...area } = cropArea(source, shape, 0.25)
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(
      source,
      x,
      y,
      area.width,
      area.height,
      0,
      0,
      width,
      height,
    )
    expect(toBlob.mock.contexts[0]).toMatchObject({ width, height })
  })

  it('sale en JPG, con lo transparente en blanco', async () => {
    const file = await cropPhoto(photo(600, 400), 'SQUARE', 0)

    expect(context.fillStyle).toBe('white')
    expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(0, 0, 400, 400)
    expect(context.fillRect).toHaveBeenCalledBefore(context.drawImage)
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85)
    expect(file).toMatchObject({ name: 'imagen.jpg', type: 'image/jpeg' })
  })

  it('si el navegador no la puede dibujar o exportar, falla', async () => {
    toBlob.mockImplementationOnce((done: BlobCallback) => done(null))
    await expect(cropPhoto(photo(600, 400), 'WIDE', 0)).rejects.toThrow()

    Object.assign(HTMLCanvasElement.prototype, { getContext: () => null })
    await expect(cropPhoto(photo(600, 400), 'WIDE', 0)).rejects.toThrow()
  })
})
