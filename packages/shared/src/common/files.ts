import type { FileKind } from './enums'

export type FileLimit = { mimes: readonly string[]; maxMegabytes: number }

const IMAGE: FileLimit = { mimes: ['image/jpeg', 'image/png', 'image/webp'], maxMegabytes: 3 }

// Los mismos que aplica la API en storage/fileRules.ts, para avisar antes de subir.
export const FILE_LIMITS: Record<FileKind, FileLimit> = {
  CV: { mimes: ['application/pdf'], maxMegabytes: 5 },
  PHOTO: IMAGE,
  LOGO: IMAGE,
  COMPANY_IMAGE: IMAGE,
  JOB_IMAGE: IMAGE,
}

// Hay sistemas que no conocen el tipo de un archivo y lo dejan vacío: ahí decide la API, que lo abre.
export function checkFile(
  kind: FileKind,
  file: { type: string; size: number },
): 'UNSUPPORTED_FILE_TYPE' | 'FILE_TOO_LARGE' | null {
  const { mimes, maxMegabytes } = FILE_LIMITS[kind]
  if (file.type && !mimes.includes(file.type)) return 'UNSUPPORTED_FILE_TYPE'
  return file.size > maxMegabytes * 1024 * 1024 ? 'FILE_TOO_LARGE' : null
}
