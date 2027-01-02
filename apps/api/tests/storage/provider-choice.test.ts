import { afterEach, beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  // El entorno se lee una sola vez, al importar.
  vi.resetModules()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

it('con STORAGE_PROVIDER=s3 los archivos van a S3', async () => {
  vi.stubEnv('STORAGE_PROVIDER', 's3')
  vi.stubEnv('S3_ENDPOINT', 'https://s3.example.com')
  vi.stubEnv('S3_REGION', 'auto')
  vi.stubEnv('S3_BUCKET', 'archivos')
  vi.stubEnv('S3_ACCESS_KEY_ID', 'id-de-prueba')
  vi.stubEnv('S3_SECRET_ACCESS_KEY', 'secreto-de-prueba')
  const { storage } = await import('../../src/storage')
  expect(storage.constructor.name).toBe('S3StorageProvider')
})

it('los tests guardan en el disco, diga lo que diga el .env', async () => {
  // dotenv no pisa una variable que ya está puesta.
  expect(process.env.STORAGE_PROVIDER).toBe('local')
  const { storage } = await import('../../src/storage')
  expect(storage.constructor.name).toBe('LocalStorageProvider')
})
