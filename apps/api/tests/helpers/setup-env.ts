import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'
import { testDatabaseUrl } from './test-database'

const storageDir = mkdtempSync(path.join(tmpdir(), 'swipzen-storage-'))
afterAll(() => rmSync(storageDir, { recursive: true, force: true }))

// Va antes de cualquier import: src/config/env.ts lee el entorno una sola vez.
Object.assign(process.env, {
  DATABASE_URL: testDatabaseUrl(),
  JWT_ACCESS_SECRET: 'secreto-solo-para-los-tests-de-la-api',
  WEB_ORIGIN: 'http://localhost:5173',
  MAIL_TRANSPORT: 'memory',
  // Con s3 en el .env, los tests escribirían y borrarían en el bucket de verdad.
  STORAGE_PROVIDER: 'local',
  STORAGE_DIR: storageDir,
})
