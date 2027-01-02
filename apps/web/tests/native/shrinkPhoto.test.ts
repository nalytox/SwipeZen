import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shrinkPhoto } from '../../src/native/shrinkPhoto'

const original = new File(['x'], 'JPEG_20261229.jpg', { type: 'image/jpeg' })
const drawImage = vi.fn()
const fillRect = vi.fn()
const close = vi.fn()

function photoOf(width: number, height: number) {
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close }))
}

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom does not draw.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
    fillRect,
  } as Partial<CanvasRenderingContext2D> as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['small'], { type }))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('shrinkPhoto', () => {
  it('achica la foto de la cámara sin deformarla', async () => {
    photoOf(3000, 4000)
    const photo = await shrinkPhoto(original)

    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1200, 1600)
    expect(photo).toMatchObject({ name: original.name, type: 'image/jpeg', size: 5 })
    expect(close).toHaveBeenCalled()
    // Without this, a photo taken with the phone upright could come out lying down.
    expect(createImageBitmap).toHaveBeenCalledWith(original, { imageOrientation: 'from-image' })
  })

  it('no agranda una foto chica', async () => {
    photoOf(640, 480)
    await shrinkPhoto(original)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 640, 480)
  })

  it('una con fondo transparente queda sobre blanco, y no sobre negro', async () => {
    photoOf(640, 480)
    const context = document.createElement('canvas').getContext('2d')!
    let color: unknown
    fillRect.mockImplementationOnce(() => (color = context.fillStyle))
    await shrinkPhoto(original)
    expect(color).toBe('white')
    expect(fillRect).toHaveBeenCalledWith(0, 0, 640, 480)
    expect(fillRect).toHaveBeenCalledBefore(drawImage)
  })

  it('si no la puede leer entrega la original, y la API decide', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('no es una imagen')))
    expect(await shrinkPhoto(original)).toBe(original)
  })
})
