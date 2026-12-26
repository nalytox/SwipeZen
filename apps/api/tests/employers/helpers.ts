import { randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { beforeEach, expect, vi } from 'vitest'
import { env } from '../../src/config/env'
import { signAccessToken } from '../../src/lib/jwt'
import { testPrisma } from '../helpers/db'

export type AuthHeaders = { Authorization: string }

// loginAs crea también el perfil, y una cuenta recién registrada no lo tiene (D-022).
export async function loginWithoutProfile() {
  const { id, role } = await testPrisma.user.create({
    data: { email: `${randomUUID()}@test.local`, passwordHash: 'hash', role: 'EMPLOYER' },
  })
  return { userId: id, headers: { Authorization: `Bearer ${signAccessToken({ id, role })}` } }
}

// Como el raceOn de auth, pero EXCLUSIVE: su bloqueo SHARE no frena un SELECT ... FOR UPDATE.
export async function raceOnProfiles<T>(calls: PromiseLike<T>[]): Promise<T[]> {
  const { results } = await testPrisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE employer_profiles IN EXCLUSIVE MODE`
    const results = Promise.all(calls)
    await vi.waitFor(async () => {
      const waiting = await tx.$queryRaw`
        SELECT 1 FROM pg_locks WHERE relation = 'employer_profiles'::regclass AND NOT granted`
      expect(waiting).toHaveLength(calls.length)
    }, 3000)
    return { results }
  })
  return results
}

// Los tests anteriores también dejan archivos en esta carpeta: solo cuentan los del test actual.
export function trackNewFiles(): () => Promise<string[]> {
  let before: string[]
  beforeEach(async () => {
    before = await readdir(env.storageDir)
  })
  return async () => (await readdir(env.storageDir)).filter((key) => !before.includes(key))
}
