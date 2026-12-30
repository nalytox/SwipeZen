import type { File } from '../generated/prisma/client'
import { logger } from '../lib/logger'
import { prisma } from '../lib/prisma'
import type { StorageProvider } from './StorageProvider'

// Para un archivo recién subido que al final nadie usa. No lanza: quien llama ya tiene su error.
export function createDiscardUpload(storage: StorageProvider) {
  return async ({ id, storageKey }: File): Promise<void> => {
    try {
      // Primero la fila: si no se puede borrar, su contenido tiene que seguir guardado.
      await prisma.file.delete({ where: { id } })
      await storage.delete(storageKey)
    } catch (err) {
      logger.error({ err, storageKey }, 'No se pudo borrar un archivo subido que quedó sin uso')
    }
  }
}
