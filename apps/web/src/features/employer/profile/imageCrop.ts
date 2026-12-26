import type { ImageShape } from '@swipzen/shared/common'

export const IMAGE_RATIO: Record<ImageShape, number> = { WIDE: 3, SQUARE: 1 }

export type Size = { width: number; height: number }
export type CropArea = Size & { x: number; y: number }

// Three times what they measure on desktop, enough for any screen.
const MAX_WIDTH: Record<ImageShape, number> = { WIDE: 1368, SQUARE: 570 }
const JPG_QUALITY = 0.85

// With less than 1 % left over, nobody would see the photo move.
const NEGLIGIBLE = 0.99

// The shape that throws away less of the photo: WIDE from √3 to 1 on.
export function shapeFor({ width, height }: Size): ImageShape {
  return width / height >= Math.sqrt(3) ? 'WIDE' : 'SQUARE'
}

// The side with something left over, or null when the photo already has that shape.
export function freeAxis(photo: Size, shape: ImageShape): 'x' | 'y' | null {
  const { width, height } = cropArea(photo, shape, 0)
  if (width < photo.width * NEGLIGIBLE) return 'x'
  if (height < photo.height * NEGLIGIBLE) return 'y'
  return null
}

// position goes from 0 (left or top) to 1 (right or bottom).
export function cropArea(photo: Size, shape: ImageShape, position: number): CropArea {
  const ratio = IMAGE_RATIO[shape]
  const width = Math.min(photo.width, photo.height * ratio)
  const height = Math.min(photo.height, photo.width / ratio)
  return {
    x: (photo.width - width) * position,
    y: (photo.height - height) * position,
    width,
    height,
  }
}

// It comes out already turned the way the photo says, and rejects if it is not an image.
export function openPhoto(file: File): Promise<ImageBitmap> {
  return createImageBitmap(file)
}

export async function cropPhoto(
  photo: ImageBitmap,
  shape: ImageShape,
  position: number,
): Promise<File> {
  const { x, y, width, height } = cropArea(photo, shape, position)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(Math.min(width, MAX_WIDTH[shape]))
  canvas.height = Math.max(1, Math.round(canvas.width / IMAGE_RATIO[shape]))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not draw the crop')
  // A JPG has no transparency, and without this it comes out black.
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(photo, x, y, width, height, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', JPG_QUALITY),
  )
  if (!blob) throw new Error('The browser could not export the crop')
  return new File([blob], 'imagen.jpg', { type: 'image/jpeg' })
}
