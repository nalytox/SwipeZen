const MAX_SIDE = 1600
const JPEG_QUALITY = 0.85

// Phones take photos larger than the 3 MB that the API accepts.
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    // The JPEG that comes out does not say how the phone was held, so it has to be drawn upright.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    if (!context) return file
    // A JPEG has no transparency: without this, what was see-through comes out black.
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    })
    return blob ? new File([blob], file.name, { type: blob.type }) : file
  } catch {
    return file
  }
}
