import { Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shareFile } from '../../src/native/shareFile'

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { rmdir: vi.fn(), writeFile: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))

const URI = 'file:///data/user/0/cl.swipezen.app/cache/downloads/cv.pdf'
const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(Filesystem.rmdir).mockResolvedValue()
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: URI })
  vi.mocked(Share.share).mockResolvedValue({})
})

const writtenPath = () => vi.mocked(Filesystem.writeFile).mock.calls[0]?.[0].path

describe('shareFile', () => {
  it('escribe el archivo en la caché privada y abre el menú de compartir', async () => {
    await shareFile(pdf, 'CV Rocío.pdf')

    expect(Filesystem.writeFile).toHaveBeenCalledWith({
      path: 'downloads/CV Rocío.pdf',
      data: btoa('%PDF-1.4'),
      directory: 'CACHE',
      recursive: true,
    })
    expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: [URI] }))
  })

  it('borra antes lo que quedó de la descarga anterior', async () => {
    await shareFile(pdf, 'cv.pdf')

    expect(Filesystem.rmdir).toHaveBeenCalledWith({
      path: 'downloads',
      directory: 'CACHE',
      recursive: true,
    })
    expect(vi.mocked(Filesystem.rmdir).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(Filesystem.writeFile).mock.invocationCallOrder[0]!,
    )
  })

  it('la primera vez no hay nada que borrar y sigue', async () => {
    vi.mocked(Filesystem.rmdir).mockRejectedValue(new Error('Folder does not exist'))
    await shareFile(pdf, 'cv.pdf')
    expect(Share.share).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['../../databases/x.pdf', 'downloads/_.._databases_x.pdf'],
    ['a/b\\c:d.pdf', 'downloads/a_b_c_d.pdf'],
    ['..', 'downloads/archivo'],
    [`${'ñ'.repeat(200)}.pdf`, `downloads/${'ñ'.repeat(76)}.pdf`],
  ])('el nombre «%s» no sale de su carpeta', async (name, path) => {
    await shareFile(pdf, name)
    expect(writtenPath()).toBe(path)
  })

  it('cerrar el menú sin elegir no es un error', async () => {
    vi.mocked(Share.share).mockRejectedValue(new Error('Share canceled'))
    await expect(shareFile(pdf, 'cv.pdf')).resolves.toBeUndefined()
  })

  it('avisa si no se pudo compartir', async () => {
    vi.mocked(Share.share).mockRejectedValue(new Error('Unsupported url'))
    await expect(shareFile(pdf, 'cv.pdf')).rejects.toThrow('Unsupported url')
  })
})
