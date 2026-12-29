import { Directory, Filesystem } from '@capacitor/filesystem'
import { SHARED_FOLDER } from './shareFile'

// The app that received a CV may still be reading it, and nothing tells when it ends.
const SHARE_TIME_MS = 10 * 60_000

// Personal data that is no longer used: the photos that Capacitor keeps after the camera, and the CV
// that was shared.
export async function clearFiles(): Promise<void> {
  const photos = { path: 'Pictures', directory: Directory.External, recursive: true }
  await Promise.all([Filesystem.rmdir(photos).catch(ignoreMissing), clearShared()])
}

async function clearShared(): Promise<void> {
  const folder = { path: SHARED_FOLDER, directory: Directory.Cache }
  const { files } = await Filesystem.readdir(folder).catch(() => ({ files: [] }))
  const old = files.filter(({ mtime }) => Date.now() - mtime > SHARE_TIME_MS)
  await Promise.all(
    old.map(({ name }) =>
      Filesystem.deleteFile({ ...folder, path: `${SHARED_FOLDER}/${name}` }).catch(ignoreMissing),
    ),
  )
}

// Without a photo or a CV there is no folder. What could not be deleted is tried again next time.
function ignoreMissing(): void {}
