import type { Response } from 'supertest'
import { expect, vi } from 'vitest'
import { createRefreshToken, hashToken } from '../../src/modules/auth/auth.tokens'
import { testPrisma } from '../helpers/db'
import { createCandidate } from '../helpers/factories'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

// Directo en la base: pasar por el login real calcularía argon2 en cada test.
export async function createSession(ownerId?: string) {
  const userId = ownerId ?? (await createCandidate()).userId
  const { sessionId, token } = createRefreshToken()
  await testPrisma.refreshToken.create({
    data: {
      id: sessionId,
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + HOUR),
      // Recién creada, el primer refresh no rotaría.
      updatedAt: new Date(Date.now() - MINUTE),
    },
  })
  return { userId, sessionId, refreshToken: token }
}

export function sessionCookie(res: Response) {
  const [cookie = ''] = [res.get('Set-Cookie') ?? []].flat()
  const [pair = '', ...attributes] = cookie.split('; ')
  return { token: pair.replace('swipzen_refresh=', ''), attributes }
}

// Frena las escrituras hasta que todas las llamadas esperan: así la carrera ocurre siempre.
export async function raceOn<T>(table: string, calls: PromiseLike<T>[]): Promise<T[]> {
  const { results } = await testPrisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`LOCK TABLE ${table} IN SHARE MODE`)
    const results = Promise.all(calls)
    await vi.waitFor(async () => {
      const waiting = await tx.$queryRaw`
        SELECT 1 FROM pg_locks WHERE relation = ${table}::regclass AND NOT granted`
      expect(waiting).toHaveLength(calls.length)
    }, 3000)
    return { results }
  })
  return results
}

// Cuenta también a quien espera la fila de otra transacción, que en pg_locks no lleva tabla.
export async function waitForLocks(count: number): Promise<void> {
  await vi.waitFor(async () => {
    // Fuera de la transacción, donde pg_stat_activity quedaría fija en su primera lectura.
    const waiting = await testPrisma.$queryRaw`
      SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`
    expect(waiting).toHaveLength(count)
  }, 3000)
}

// Para pedidos que escriben en refresh_tokens: bloquearla fija cuál va primero.
export async function runInOrder<T>(first: () => PromiseLike<T>, second: () => PromiseLike<T>) {
  const { results } = await testPrisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE refresh_tokens IN SHARE MODE`
    const one = Promise.resolve(first())
    await waitForLocks(1)
    const two = Promise.resolve(second())
    await waitForLocks(2)
    return { results: Promise.all([one, two]) }
  })
  return results
}
