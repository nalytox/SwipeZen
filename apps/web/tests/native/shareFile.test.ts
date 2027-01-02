import { Filesystem, type FileInfo } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shareFile } from '../../src/native/shareFile'

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { rmdir: vi.fn(), readdir: vi.fn(), writeFile: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))

const URI = 'file:///data/user/0/cl.swipezen.app/cache/downloads/cv.pdf'
const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

const NOW = 1_798_520_000_000
const sharedAgo = (name: string, minutes: number): FileInfo => ({
  name,
  type: 'directory',
  size: 0,
  mtime: NOW - minutes * 60_000,
  uri: `file:///cache/downloads/${name}`,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.mocked(Filesystem.readdir).mockResolvedValue({ files: [] })
  vi.mocked(Filesystem.rmdir).mockResolvedValue()
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: URI })
  vi.mocked(Share.share).mockResolvedValue({})
})

afterEach(() => {
  vi.useRealTimers()
})

const writtenPath = () => vi.mocked(Filesystem.writeFile).mock.calls[0]?.[0].path

describe('shareFile', () => {
  it('escribe el archivo en la caché privada y abre el menú de compartir', async () => {
    await shareFile(pdf, 'CV Rocío.pdf')

    expect(Filesystem.writeFile).toHaveBeenCalledWith({
      path: `downloads/${NOW}/CV Rocío.pdf`,
      data: btoa('%PDF-1.4'),
      directory: 'CACHE',
      recursive: true,
    })
    expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: [URI] }))
  })

  it('antes borra los anteriores, menos el que otra app puede estar leyendo', async () => {
    vi.mocked(Filesystem.readdir).mockResolvedValue({
      files: [sharedAgo('viejo', 11), sharedAgo('reciente', 1)],
    })
    await shareFile(pdf, 'cv.pdf')

    expect(vi.mocked(Filesystem.rmdir).mock.calls).toEqual([
      [{ path: 'downloads/viejo', directory: 'CACHE', recursive: true }],
    ])
  })

  it('otro CV con el mismo nombre no pisa al anterior', async () => {
    await shareFile(pdf, 'cv.pdf')
    vi.setSystemTime(NOW + 5_000)
    await shareFile(pdf, 'cv.pdf')

    const paths = vi.mocked(Filesystem.writeFile).mock.calls.map(([options]) => options.path)
    expect(new Set(paths).size).toBe(2)
  })

  it('la primera vez no hay nada que borrar y sigue', async () => {
    vi.mocked(Filesystem.readdir).mockRejectedValue(new Error('Folder does not exist'))
    await shareFile(pdf, 'cv.pdf')
    expect(Share.share).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['../../databases/x.pdf', '_.._databases_x.pdf'],
    ['a/b\\c:d.pdf', 'a_b_c_d.pdf'],
    ['..', 'archivo'],
    [`${'ñ'.repeat(200)}.pdf`, `${'ñ'.repeat(76)}.pdf`],
  ])('el nombre «%s» no sale de su carpeta', async (name, safe) => {
    await shareFile(pdf, name)
    expect(writtenPath()).toBe(`downloads/${NOW}/${safe}`)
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
