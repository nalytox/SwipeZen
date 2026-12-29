import { Filesystem, type FileInfo } from '@capacitor/filesystem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFiles } from '../../src/native/clearFiles'

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', External: 'EXTERNAL' },
  Filesystem: { rmdir: vi.fn(), readdir: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: {} }))

const sharedAgo = (name: string, minutes: number): FileInfo => ({
  name,
  type: 'directory',
  size: 0,
  mtime: Date.now() - minutes * 60_000,
  uri: `file:///cache/downloads/${name}`,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(Filesystem.rmdir).mockResolvedValue()
  vi.mocked(Filesystem.readdir).mockResolvedValue({ files: [] })
})

describe('clearFiles', () => {
  it('borra las fotos que dejó la cámara', async () => {
    await clearFiles()
    expect(Filesystem.rmdir).toHaveBeenCalledWith({
      path: 'Pictures',
      directory: 'EXTERNAL',
      recursive: true,
    })
  })

  it('borra los CV compartidos, salvo que otra app todavía los pueda estar leyendo', async () => {
    vi.mocked(Filesystem.readdir).mockResolvedValue({
      files: [sharedAgo('viejo', 11), sharedAgo('reciente', 1)],
    })
    await clearFiles()
    const deleted = vi.mocked(Filesystem.rmdir).mock.calls.map(([options]) => options.path)
    expect(deleted).toEqual(['Pictures', 'downloads/viejo'])
  })

  it('sin nada que borrar no falla', async () => {
    vi.mocked(Filesystem.rmdir).mockRejectedValue(new Error('Folder does not exist'))
    vi.mocked(Filesystem.readdir).mockRejectedValue(new Error('Folder does not exist'))
    await expect(clearFiles()).resolves.toBeUndefined()
  })
})
