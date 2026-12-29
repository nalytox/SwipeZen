import { AuthResponseSchema } from '@swipzen/shared/common'
import argon2 from 'argon2'
import request, { type Response } from 'supertest'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { testApp } from '../helpers/app'
import { resetDb, testPrisma } from '../helpers/db'
import { createSession, sessionCookie } from './helpers'

const app = testApp()
const password = 'Clave-segura-1'
const refreshTokenFormat = /^[0-9a-f-]{36}\.[\w-]{43}$/

function register(body: object) {
  return request(app).post('/api/v1/auth/register').send(body)
}

function login(body: object) {
  return request(app).post('/api/v1/auth/login').send(body)
}

function refresh(refreshToken: string) {
  return request(app).post('/api/v1/auth/refresh').send({ refreshToken })
}

beforeAll(async () => {
  await resetDb()
})

describe('POST /auth/register', () => {
  describe('desde la web', () => {
    const email = 'ana@example.com'
    let res: Response

    beforeAll(async () => {
      res = await register({ email, password, role: 'CANDIDATE' })
    })

    it('da 201 con la sesión y sin refreshToken en el body', () => {
      expect(res.status).toBe(201)
      expect(AuthResponseSchema.safeParse(res.body).success).toBe(true)
      expect(res.body).toEqual({
        accessToken: expect.any(String),
        user: { id: expect.any(String), email, role: 'CANDIDATE' },
      })
    })

    it('deja el refresh en una cookie httpOnly de 30 días, solo para /auth', () => {
      const { token, attributes } = sessionCookie(res)
      expect(token).toMatch(refreshTokenFormat)
      expect(attributes).toEqual(
        expect.arrayContaining([
          'HttpOnly',
          'SameSite=Lax',
          'Path=/api/v1/auth',
          `Max-Age=${30 * 24 * 60 * 60}`,
        ]),
      )
      expect(attributes).not.toContain('Secure')
    })

    it('el accessToken ya sirve', async () => {
      const me = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
      expect(me.status).toBe(200)
      expect(me.body).toEqual(res.body.user)
    })

    it('la cookie ya sirve para refrescar la sesión', async () => {
      const refreshed = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `swipzen_refresh=${sessionCookie(res).token}`)
      expect(refreshed.status).toBe(200)
      expect(refreshed.body.user).toEqual(res.body.user)
      // Crear la sesión cuenta como rotación: en los 10 segundos siguientes no se cambia.
      expect(sessionCookie(refreshed).token).toBe(sessionCookie(res).token)
    })

    it('guarda la contraseña con argon2id', async () => {
      const user = await testPrisma.user.findUniqueOrThrow({ where: { email } })
      expect(user.passwordHash).toMatch(/^\$argon2id\$/)
    })

    it('no crea el perfil', async () => {
      expect(await testPrisma.candidateProfile.count({ where: { user: { email } } })).toBe(0)
    })
  })

  it('con X-Client: mobile el refresh va en el body y no hay cookie', async () => {
    const email = 'movil@example.com'
    const res = await register({ email, password, role: 'EMPLOYER' }).set('X-Client', 'mobile')
    expect(res.status).toBe(201)
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.stringMatching(refreshTokenFormat),
      user: { id: expect.any(String), email, role: 'EMPLOYER' },
    })
    expect(res.get('Set-Cookie')).toBeUndefined()
  })

  it('un email repetido da 409, aunque cambien las mayúsculas', async () => {
    const email = 'repetido@example.com'
    await testPrisma.user.create({ data: { email, passwordHash: 'hash', role: 'CANDIDATE' } })
    const res = await register({ email: 'Repetido@Example.COM', password, role: 'EMPLOYER' })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: { code: 'EMAIL_TAKEN', message: expect.any(String) } })
    expect(res.get('Set-Cookie')).toBeUndefined()
  })

  it('cierra la sesión de la cookie que reemplaza', async () => {
    const { refreshToken } = await createSession()
    const res = await register({ email: 'eva@example.com', password, role: 'CANDIDATE' }).set(
      'Cookie',
      `swipzen_refresh=${refreshToken}`,
    )
    expect(res.status).toBe(201)
    expect((await refresh(refreshToken)).status).toBe(401)
  })

  it('con un email repetido no cierra la sesión que había', async () => {
    const email = 'ocupado@example.com'
    await testPrisma.user.create({ data: { email, passwordHash: 'hash', role: 'CANDIDATE' } })
    const { refreshToken } = await createSession()
    const res = await register({ email, password, role: 'CANDIDATE' }).set(
      'Cookie',
      `swipzen_refresh=${refreshToken}`,
    )
    expect(res.status).toBe(409)
    expect((await refresh(refreshToken)).status).toBe(200)
  })

  it.each([
    ['una contraseña débil', 'password', { password: 'sinnumeros' }],
    ['un rol que no existe', 'role', { role: 'ADMIN' }],
    ['un email mal escrito', 'email', { email: 'nueva@' }],
  ])('%s da 400 y no crea la cuenta', async (_case, path, invalid) => {
    const email = 'nueva@example.com'
    const res = await register({ email, password, role: 'CANDIDATE', ...invalid })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
    expect(await testPrisma.user.count({ where: { email } })).toBe(0)
  })
})

describe('POST /auth/login', () => {
  const email = 'luis@example.com'
  let user: { id: string; email: string; role: string }

  beforeAll(async () => {
    const passwordHash = await argon2.hash(password)
    user = await testPrisma.user.create({
      data: { email, passwordHash, role: 'EMPLOYER' },
      select: { id: true, email: true, role: true },
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('da 200 con la sesión en el body y el refresh en la cookie', async () => {
    const res = await login({ email: 'Luis@Example.com', password })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ accessToken: expect.any(String), user })
    expect(sessionCookie(res).token).toMatch(refreshTokenFormat)
  })

  it('con X-Client: mobile el refresh va en el body y no hay cookie', async () => {
    const res = await login({ email, password }).set('X-Client', 'mobile')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.stringMatching(refreshTokenFormat),
      user,
    })
    expect(res.get('Set-Cookie')).toBeUndefined()
  })

  it('cierra la sesión de la cookie que reemplaza', async () => {
    const { refreshToken } = await createSession()
    const res = await login({ email, password }).set('Cookie', `swipzen_refresh=${refreshToken}`)
    expect(res.status).toBe(200)
    expect((await refresh(refreshToken)).status).toBe(401)
    expect((await refresh(sessionCookie(res).token)).status).toBe(200)
  })

  it('con la contraseña incorrecta no cierra la sesión que había', async () => {
    const { refreshToken } = await createSession()
    const res = await login({ email, password: 'Otra-clave-2' }).set(
      'Cookie',
      `swipzen_refresh=${refreshToken}`,
    )
    expect(res.status).toBe(401)
    expect((await refresh(refreshToken)).status).toBe(200)
  })

  it('borra las sesiones vencidas de cualquier cuenta y deja las demás', async () => {
    const expired = await createSession()
    const valid = await createSession()
    await testPrisma.refreshToken.update({
      where: { id: expired.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    expect((await login({ email, password })).status).toBe(200)
    const rows = await testPrisma.refreshToken.findMany({
      where: { id: { in: [expired.sessionId, valid.sessionId] } },
    })
    expect(rows.map((row) => row.id)).toEqual([valid.sessionId])
  })

  it('contraseña incorrecta y email desconocido dan el mismo 401', async () => {
    const wrongPassword = await login({ email, password: 'Otra-clave-2' })
    const unknownEmail = await login({ email: 'nadie@example.com', password })
    expect(wrongPassword.status).toBe(401)
    expect(wrongPassword.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: expect.any(String) },
    })
    expect(wrongPassword.get('Set-Cookie')).toBeUndefined()
    expect(unknownEmail.status).toBe(401)
    expect(unknownEmail.body).toEqual(wrongPassword.body)
    expect(unknownEmail.get('Set-Cookie')).toBeUndefined()
  })

  it('un email desconocido cuesta un argon2 completo: el tiempo no lo delata', async () => {
    const verify = vi.spyOn(argon2, 'verify')
    await login({ email: 'nadie@example.com', password })
    expect(verify).toHaveBeenCalledOnce()
    const [digest] = verify.mock.calls[0]!
    expect(argon2.needsRehash(digest)).toBe(false)
  })

  it('sin contraseña da 400', async () => {
    const res = await login({ email })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })
})
