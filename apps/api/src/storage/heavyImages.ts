// Archivos válidos y de pocos KB que ocupan a la API por mucho tiempo o le llenan la memoria. Su
// tamaño en píxeles no los delata: hay que recorrer sus partes antes de abrirlos.
const MAX_JPEG_SCANS = 100
const MAX_WEBP_FRAMES = 1000

const PNG_TEXT = ['tEXt', 'zTXt', 'iTXt']

// Salta de marcador en marcador, como el decodificador: un FF DA dentro de un segmento, o después
// del final, no es una pasada.
function countJpegScans(image: Buffer): number {
  let scans = 0
  let position = 2
  for (;;) {
    position = image.indexOf(0xff, position)
    if (position < 0) return scans
    while (image[position] === 0xff) position++
    const marker = image[position++]
    if (marker === undefined || marker === 0xd9) return scans
    // Estos no traen largo. FF 00 es un dato, no un marcador.
    if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (position + 2 > image.length) return scans
    if (marker === 0xda) scans++
    position += image.readUInt16BE(position)
  }
}

function countWebpFrames(image: Buffer): number {
  let frames = 0
  let position = 12
  while (position + 8 <= image.length) {
    if (image.toString('latin1', position, position + 4) === 'ANMF') frames++
    const size = image.readUInt32LE(position + 4)
    position += 8 + size + (size % 2)
  }
  return frames
}

export function isTooHeavy(image: Buffer): boolean {
  if (image[0] === 0xff) return countJpegScans(image) > MAX_JPEG_SCANS
  if (image[0] === 0x52) return countWebpFrames(image) > MAX_WEBP_FRAMES
  return false
}

// El texto de un PNG puede venir comprimido y ocupar gigas al abrirlo. Es un metadato que se iba a
// borrar igual: se saca antes.
export function withoutPngText(image: Buffer): Buffer {
  if (image[0] !== 0x89) return image
  const kept = [image.subarray(0, 8)]
  let position = 8
  while (position + 8 <= image.length) {
    const end = position + 12 + image.readUInt32BE(position)
    const type = image.toString('latin1', position + 4, position + 8)
    if (!PNG_TEXT.includes(type)) kept.push(image.subarray(position, end))
    position = end
  }
  return Buffer.concat(kept)
}
