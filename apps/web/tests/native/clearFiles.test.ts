import { Filesystem, type FileInfo } from '@capacitor/filesystem'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFiles } from '../../src/native/clearFiles'

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', External: 'EXTERNAL' },
  Filesystem: { rmdir: vi.fn(), readdir: vi.fn(), deleteFile: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: {} }))

const sharedAgo = (name: string, minutes: number): FileInfo => ({
  name,
  type: 'file',
  size: 1,
  mtime: Date.now() - minutes * 60_000,
  uri: `file:///cache/downloads/${name}`,
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(Filesystem.rmdir).mockResolvedValue()
  vi.mocked(Filesystem.deleteFile).mockResolvedValue()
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

  it('borra el CV compartido, salvo que otra app todavía lo pueda estar leyendo', async () => {
    vi.mocked(Filesystem.readdir).mockResolvedValue({
      files: [sharedAgo('viejo.pdf', 11), sharedAgo('recién.pdf', 1)],
    })
    await clearFiles()
    expect(vi.mocked(Filesystem.deleteFile).mock.calls).toEqual([
      [{ path: 'downloads/viejo.pdf', directory: 'CACHE' }],
    ])
  })

  it('sin nada que borrar no falla', async () => {
    vi.mocked(Filesystem.rmdir).mockRejectedValue(new Error('Folder does not exist'))
    vi.mocked(Filesystem.readdir).mockRejectedValue(new Error('Folder does not exist'))
    await expect(clearFiles()).resolves.toBeUndefined()
  })
})
