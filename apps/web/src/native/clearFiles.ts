import { Directory, Filesystem } from '@capacitor/filesystem'
import { clearShared } from './shareFile'

// Personal data that is no longer used: the photos that Capacitor keeps after the camera, and the CV
// that was shared. It is the own folder of the app, so no version of Android asks for a permission.
export async function clearFiles(): Promise<void> {
  const photos = { path: 'Pictures', directory: Directory.External, recursive: true }
  // Without photos there is no folder.
  await Promise.all([Filesystem.rmdir(photos).catch(() => {}), clearShared()])
}
