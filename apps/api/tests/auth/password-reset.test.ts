import { createHash } from 'node:crypto'
import { inspect } from 'node:util'
import argon2 from 'argon2'
import request from 'supertest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { env } from '../../src/config/env'
import { logger } from '../../src/lib/logger'
import { mailer, outbox } from '../../src/lib/mailer'
import { prisma } from '../../src/lib/prisma'
import { requestPasswordReset } from '../../src/modules/auth/auth.service'
import { createOpaqueToken, hashToken } from '../../src/modules/auth/auth.tokens'
import { testApp } from '../helpers/app'
import { resetDb, testPrisma } from '../helpers/db'
import { createCandidate } from '../helpers/factories'
import { createSession, runInOrder, waitForLocks } from './helpers'

const HOUR = 60 * 60 * 1000
const app = testApp()

function post(path: string, body: object) {
  return request(app).post(`/api/v1/auth/${path}`).send(body)
}

function findUser(id: string) {
  return testPrisma.user.findUniqueOrThrow({ where: { id } })
}

async function createAccount() {
  const { userId } = await createCandidate()
  return findUser(userId)
}

async function createResetToken(userId: string, ttl = HOUR) {
  const { token, tokenHash } = createOpaqueToken()
  await testPrisma.passwordResetToken.create({
    data: { userId, tokenHash, expiresAt: new Date(Date.now() + ttl) },
  })
  return token
}

// La respuesta sale antes que el correo.
async function linkSentTo(email: string) {
  const { subject, text } = await vi.waitFor(() => {
    const mail = outbox.find(({ to }) => to === email)
    expect(mail).toBeDefined()
    return mail!
  })
  const [url = '', token = ''] = /^http\S+token=(\S+)$/m.exec(text) ?? []
  return { subject, url, token }
}

beforeAll(async () => {
  await resetDb()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /auth/forgot-password', () => {
  it('da 204 sin cuerpo y manda un correo con el enlace', async () => {
    const { email } = await createAccount()
    const res = await post('forgot-password', { email })
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    const { subject, url } = await linkSentTo(email)
    expect(subject).toBe('Restablece tu contraseña de SwipeZen')
    expect(url).toMatch(/^http:\/\/localhost:5173\/recuperar\?token=[\w-]{43}$/)
  })

  it('manda a lo más 3 enlaces cada 15 minutos a la misma cuenta, también si llegan juntos', async () => {
    const { id, email } = await createAccount()
    const sent = () => outbox.filter(({ to }) => to === email).length
    await Promise.all(Array.from({ length: 6 }, () => requestPasswordReset(email)))
    expect(sent()).toBe(3)
    await requestPasswordReset(email)
    expect(sent()).toBe(3)

    await testPrisma.passwordResetToken.updateMany({
      where: { userId: id },
      data: { createdAt: new Date(Date.now() - 16 * 60 * 1000) },
    })
    await requestPasswordReset(email)
    expect(sent()).toBe(4)
  })

  it('pasado el tope, la respuesta es la misma', async () => {
    const { email } = await createAccount()
    for (let i = 0; i < 3; i++) await requestPasswordReset(email)
    const res = await post('forgot-password', { email })
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
  })

  it('un correo que no salió no cuenta para el tope', async () => {
    const { email } = await createAccount()
    const send = vi.spyOn(mailer, 'send').mockRejectedValue(new Error('SMTP caído'))
    for (let i = 0; i < 3; i++) await expect(requestPasswordReset(email)).rejects.toThrow('SMTP')
    send.mockRestore()
    await requestPasswordReset(email)
    expect(outbox.filter(({ to }) => to === email)).toHaveLength(1)
  })

  it('con varios WEB_ORIGIN, el enlace usa el primero', async () => {
    vi.spyOn(env, 'webOrigins', 'get').mockReturnValue(['https://web.example', 'https://localhost'])
    const { email } = await createAccount()
    await post('forgot-password', { email })
    const { url } = await linkSentTo(email)
    expect(url).toMatch(/^https:\/\/web\.example\/recuperar\?token=/)
  })

  it('el enlace dura una hora, y en la base queda el sha256 del token', async () => {
    const { id, email } = await createAccount()
    const before = Date.now()
    await post('forgot-password', { email })
    const { token } = await linkSentTo(email)
    const row = await testPrisma.passwordResetToken.findFirstOrThrow({ where: { userId: id } })
    expect(row.tokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(row.expiresAt.getTime()).toBeGreaterThanOrEqual(before + HOUR)
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + HOUR)
  })

  it('un email desconocido da el mismo 204 y ningún correo', async () => {
    const email = 'nadie@example.com'
    const res = await post('forgot-password', { email })
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    // Directo al servicio, que sí avisa cuando termina.
    await requestPasswordReset(email)
    expect(outbox.filter(({ to }) => to === email)).toEqual([])
  })

  it('responde sin esperar a que salga el correo', async () => {
    const { email } = await createAccount()
    const send = vi.spyOn(mailer, 'send').mockReturnValue(new Promise(() => {}))
    expect((await post('forgot-password', { email })).status).toBe(204)
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce())
  })

  it('si el correo falla igual da 204, y la falla queda en el log sin el email', async () => {
    const { email } = await createAccount()
    const failure = new Error('smtp caído')
    vi.spyOn(mailer, 'send').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    expect((await post('forgot-password', { email })).status).toBe(204)
    await vi.waitFor(() => {
      expect(error.mock.calls).toEqual([[{ err: failure }, expect.any(String)]])
    })
    expect(inspect(error.mock.calls)).not.toContain(email)
  })

  it('un email mal escrito da 400', async () => {
    const res = await post('forgot-password', { email: 'ana@' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('limpieza de enlaces vencidos', () => {
  it('pedir un enlace borra los vencidos de cualquier cuenta y deja los demás', async () => {
    const someone = await createAccount()
    await createResetToken(someone.id, -1000)
    const valid = hashToken(await createResetToken(someone.id))
    const { id, email } = await createAccount()
    await requestPasswordReset(email)
    const rows = await testPrisma.passwordResetToken.findMany({
      where: { userId: { in: [someone.id, id] } },
    })
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.tokenHash)).toContain(valid)
  })

  it('si la limpieza falla, el correo sale igual', async () => {
    const { email } = await createAccount()
    const failure = new Error('base ocupada')
    vi.spyOn(prisma.passwordResetToken, 'deleteMany').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    await requestPasswordReset(email)
    expect(outbox.some(({ to }) => to === email)).toBe(true)
    expect(error.mock.calls).toEqual([[{ err: failure }, expect.any(String)]])
  })
})

describe('POST /auth/reset-password', () => {
  describe('con el enlace del correo', () => {
    const email = 'ana@example.com'
    const oldPassword = 'Clave-vieja-1'
    const password = 'Clave-nueva-2'
    let used: { token: string; otherLink: string; refreshTokens: string[] }
    let someoneElse: { userId: string; refreshToken: string }

    beforeAll(async () => {
      const passwordHash = await argon2.hash(oldPassword)
      const user = await testPrisma.user.create({ data: { email, passwordHash, role: 'EMPLOYER' } })
      const sessions = [await createSession(user.id), await createSession(user.id)]
      const otherLink = await createResetToken(user.id)
      someoneElse = await createSession()
      await createResetToken(someoneElse.userId)

      await post('forgot-password', { email })
      const { token } = await linkSentTo(email)
      const res = await post('reset-password', { token, password })
      expect(res.status).toBe(204)
      expect(res.text).toBe('')
      used = { token, otherLink, refreshTokens: sessions.map((session) => session.refreshToken) }
    })

    it('se entra con la contraseña nueva y no con la anterior', async () => {
      expect((await post('login', { email, password })).status).toBe(200)
      expect((await post('login', { email, password: oldPassword })).status).toBe(401)
    })

    it('se cierran todas las sesiones abiertas', async () => {
      for (const refreshToken of used.refreshTokens) {
        expect((await post('refresh', { refreshToken })).status).toBe(401)
      }
    })

    it('un token usado da 400', async () => {
      const res = await post('reset-password', { token: used.token, password: 'Clave-tercera-3' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: { code: 'TOKEN_INVALID', message: expect.any(String) } })
    })

    it('los demás enlaces de la cuenta dejan de servir', async () => {
      const res = await post('reset-password', { token: used.otherLink, password })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('TOKEN_INVALID')
    })

    it('las sesiones y los enlaces de otra persona siguen vigentes', async () => {
      const { userId, refreshToken } = someoneElse
      expect((await post('refresh', { refreshToken })).status).toBe(200)
      const link = await testPrisma.passwordResetToken.findFirstOrThrow({ where: { userId } })
      expect(link.usedAt).toBeNull()
    })
  })

  it('un token vencido da 400', async () => {
    const { id, passwordHash } = await createAccount()
    const token = await createResetToken(id)
    await testPrisma.passwordResetToken.updateMany({
      where: { userId: id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    const res = await post('reset-password', { token, password: 'Clave-nueva-2' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('TOKEN_INVALID')
    expect((await findUser(id)).passwordHash).toBe(passwordHash)
  })

  it('una contraseña débil da 400 y el token sigue sirviendo', async () => {
    const { id } = await createAccount()
    const token = await createResetToken(id)
    const res = await post('reset-password', { token, password: 'corta' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect((await post('reset-password', { token, password: 'Clave-nueva-2' })).status).toBe(204)
  })

  it('si falla a mitad de camino no cambia nada y el token sigue sirviendo', async () => {
    const { userId } = await createSession()
    const { passwordHash } = await findUser(userId)
    const token = await createResetToken(userId)
    // Hace fallar el último paso, cerrar las sesiones.
    await testPrisma.$executeRaw`
      ALTER TABLE refresh_tokens ADD CONSTRAINT no_revoke CHECK (revoked_at IS NULL) NOT VALID`
    try {
      const res = await post('reset-password', { token, password: 'Clave-nueva-2' })
      expect(res.status).toBe(500)
    } finally {
      await testPrisma.$executeRaw`ALTER TABLE refresh_tokens DROP CONSTRAINT no_revoke`
    }
    expect((await findUser(userId)).passwordHash).toBe(passwordHash)
    expect((await post('reset-password', { token, password: 'Clave-nueva-2' })).status).toBe(204)
  })

  it.each([
    ['del mismo enlace', 1],
    ['de dos enlaces de la cuenta', 2],
  ])('dos usos simultáneos %s: uno gana y el otro recibe 400', async (_name, links) => {
    const { id } = await createAccount()
    const first = await createResetToken(id)
    const second = links === 1 ? first : await createResetToken(id)
    const { results } = await testPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id}::uuid FOR UPDATE`
      const sent = [first, second].map((token, n) =>
        Promise.resolve(post('reset-password', { token, password: `Clave-nueva-${n}` })),
      )
      await waitForLocks(2)
      return { results: Promise.all(sent) }
    })
    const responses = await results
    expect(responses.map((res) => res.status).sort()).toEqual([204, 400])
    expect(responses.find((res) => res.status === 400)?.body.error.code).toBe('TOKEN_INVALID')
    // Quien recibió 400 no puede haber cambiado la contraseña.
    const winner = responses.findIndex((res) => res.status === 204)
    const { passwordHash } = await findUser(id)
    expect(await argon2.verify(passwordHash, `Clave-nueva-${winner}`)).toBe(true)
  })

  it.each(['usado', 'vencido'])('un enlace %s no espera ni bloquea la cuenta', async (kind) => {
    const { id } = await createAccount()
    const token = await createResetToken(id, kind === 'vencido' ? -1000 : HOUR)
    if (kind === 'usado') {
      await testPrisma.passwordResetToken.updateMany({
        where: { userId: id },
        data: { usedAt: new Date() },
      })
    }
    await testPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id}::uuid FOR UPDATE`
      const res = await post('reset-password', { token, password: 'Clave-nueva-2' })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('TOKEN_INVALID')
    })
  })

  describe('si se cruza con un login con la contraseña anterior', () => {
    const oldPassword = 'Clave-vieja-1'

    async function setup() {
      const { id, email } = await createAccount()
      await testPrisma.user.update({
        where: { id },
        data: { passwordHash: await argon2.hash(oldPassword) },
      })
      const token = await createResetToken(id)
      return {
        login: () => post('login', { email, password: oldPassword }),
        reset: () => post('reset-password', { token, password: 'Clave-nueva-2' }),
        openSessions: () =>
          testPrisma.refreshToken.count({ where: { userId: id, revokedAt: null } }),
      }
    }

    it('con el cambio ya en curso, el login da 401 y no abre sesión', async () => {
      const { login, reset, openSessions } = await setup()
      const [resetRes, loginRes] = await runInOrder(reset, login)
      expect(resetRes.status).toBe(204)
      expect(loginRes.status).toBe(401)
      expect(loginRes.body.error.code).toBe('INVALID_CREDENTIALS')
      expect(await openSessions()).toBe(0)
    })

    it('con el login ya en curso, el cambio cierra esa sesión', async () => {
      const { login, reset, openSessions } = await setup()
      const [loginRes, resetRes] = await runInOrder(login, reset)
      expect(loginRes.status).toBe(200)
      expect(resetRes.status).toBe(204)
      expect(await openSessions()).toBe(0)
    })
  })

  describe('si se cruza con un refresh de una sesión abierta', () => {
    async function setup() {
      const { userId, refreshToken } = await createSession()
      const token = await createResetToken(userId)
      return {
        refresh: () => post('refresh', { refreshToken }),
        reset: () => post('reset-password', { token, password: 'Clave-nueva-2' }),
        openSessions: () => testPrisma.refreshToken.count({ where: { userId, revokedAt: null } }),
      }
    }

    it('si el cambio llega primero, no queda ninguna sesión abierta', async () => {
      const { refresh, reset, openSessions } = await setup()
      const [resetRes] = await runInOrder(reset, refresh)
      expect(resetRes.status).toBe(204)
      expect(await openSessions()).toBe(0)
    })

    it('si el refresh llega primero, el cambio cierra también la sesión renovada', async () => {
      const { refresh, reset, openSessions } = await setup()
      const [, resetRes] = await runInOrder(refresh, reset)
      expect(resetRes.status).toBe(204)
      expect(await openSessions()).toBe(0)
    })
  })
})
