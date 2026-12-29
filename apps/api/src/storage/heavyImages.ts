// Archivos válidos y de pocos KB que ocupan a la API por mucho tiempo o le llenan la memoria. Su
// tamaño en píxeles no los delata, y el timeout de sharp no corta la lectura de pasadas ni de cuadros.
const MAX_JPEG_SCANS = 100
const MAX_WEBP_FRAMES = 1000
const JPEG_SCAN = Buffer.from([0xff, 0xda])
const WEBP_FRAME = Buffer.from('ANMF')

const PNG_TEXT = ['tEXt', 'zTXt', 'iTXt']

// Cuenta la marca en todo el archivo, sin seguir los largos que declara: con un largo falso, lo que
// se salta quien los sigue lo abre igual el decodificador. Contar de más no afecta a una foto normal.
function countMarks(image: Buffer, mark: Buffer): number {
  let count = 0
  let position = image.indexOf(mark)
  while (position >= 0) {
    count++
    position = image.indexOf(mark, position + mark.length)
  }
  return count
}

export function isTooHeavy(image: Buffer): boolean {
  if (image[0] === 0xff) return countMarks(image, JPEG_SCAN) > MAX_JPEG_SCANS
  if (image[0] === 0x52) return countMarks(image, WEBP_FRAME) > MAX_WEBP_FRAMES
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
