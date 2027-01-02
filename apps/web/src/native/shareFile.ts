import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

const FOLDER = 'downloads'
// The app that received a CV may still be reading it, and nothing tells when it ends.
const SHARE_TIME_MS = 10 * 60_000
// A name can take 255 bytes, and a letter up to 3.
const MAX_NAME_LENGTH = 80

// The WebView does not download `blob:` links. The menu of the system lets save the file in Drive,
// send it or open it, and needs no storage permission.
export async function shareFile(blob: Blob, name: string): Promise<void> {
  // A CV has personal data, so it does not pile up in the cache.
  await clearShared()
  const { uri } = await Filesystem.writeFile({
    // Two versions of a CV can have the same name, and the first one may still be in use.
    path: `${FOLDER}/${Date.now()}/${safeName(name)}`,
    data: await toBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  })
  try {
    await Share.share({ files: [uri], dialogTitle: 'Guardar o enviar' })
  } catch (error) {
    if (!(error instanceof Error && error.message === 'Share canceled')) throw error
  }
}

export async function clearShared(): Promise<void> {
  const folder = { path: FOLDER, directory: Directory.Cache }
  // Before the first one there is no folder. What could not be deleted is tried again next time.
  const { files } = await Filesystem.readdir(folder).catch(() => ({ files: [] }))
  const old = files.filter(({ mtime }) => Date.now() - mtime > SHARE_TIME_MS)
  await Promise.all(
    old.map(({ name }) =>
      Filesystem.rmdir({ ...folder, path: `${FOLDER}/${name}`, recursive: true }).catch(() => {}),
    ),
  )
}

// The name comes from whoever uploaded the file: it must not reach another folder.
function safeName(name: string): string {
  const safe = name.replace(/[/\\:*?"<>|\p{Cc}]/gu, '_').replace(/^\.+/, '')
  return safe.slice(-MAX_NAME_LENGTH) || 'archivo'
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^[^,]*,/, ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
