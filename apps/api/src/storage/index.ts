import { env } from '../config/env'
import { createDiscardUpload } from './discardUpload'
import { LocalStorageProvider } from './LocalStorageProvider'
import { S3StorageProvider } from './S3StorageProvider'
import { createSaveUpload } from './saveUpload'
import type { StorageProvider } from './StorageProvider'

export const storage: StorageProvider = env.s3
  ? new S3StorageProvider(env.s3)
  : new LocalStorageProvider(env.storageDir)
export const saveUpload = createSaveUpload(storage)
export const discardUpload = createDiscardUpload(storage)
