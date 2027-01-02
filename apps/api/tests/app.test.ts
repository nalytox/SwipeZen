import type { Role } from '@swipzen/shared/common'
import type { Router } from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app'
import { env } from '../src/config/env'
import { logger } from '../src/lib/logger'
import { candidateApplicationsRouter } from '../src/modules/applications/candidate/applications.routes'
import { employerApplicationsRouter } from '../src/modules/applications/employer/applications.routes'
import { candidatesRouter } from '../src/modules/candidates/candidates.routes'
import { employersRouter } from '../src/modules/employers/employers.routes'
import { feedRouter, jobDetailRouter } from '../src/modules/feed/feed.routes'
import { filesRouter } from '../src/modules/files/files.routes'
import { jobsRouter } from '../src/modules/jobs/jobs.routes'
import { matchesRouter } from '../src/modules/matches/matches.routes'
import { testApp } from './helpers/app'
import { loginAs } from './helpers/auth'

const WEB = 'http://localhost:5173'
const PROBE = '/ruta/de/prueba'

afterEach(() => {
  vi.restoreAllMocks()
})

// El router de auth se crea en cada createApp: la ruta de prueba se agrega al salir de la fábrica.
vi.mock('../src/modules/auth/auth.routes', async (importOriginal) => {
  const auth = await importOriginal<typeof import('../src/modules/auth/auth.routes')>()
  return {
    createAuthRouter: (limit: number) =>
      auth.createAuthRouter(limit).get(PROBE, (req, res) => {
        res.json({ limit, cookies: req.cookies })
      }),
  }
})

describe('createApp', () => {
  it('una ruta que no existe bajo /api/v1 da 404 NOT_FOUND', async () => {
    const res = await request(testApp()).get('/api/v1/nada')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } })
  })

  it('un JSON roto da 400 VALIDATION_ERROR', async () => {
    const res = await request(testApp()).post('/api/v1/auth/login').type('json').send('{"email":')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it.each(['gzip', 'deflate', 'br', 'zstd'])(
    'un body que dice venir en %s da 400 sin quedar como error interno',
    async (encoding) => {
      const error = vi.spyOn(logger, 'error')
      const req = request(testApp())
        .post('/api/v1/auth/login')
        .set({ 'Content-Type': 'application/json', 'Content-Encoding': encoding })
      req.write('{"email":"ana@example.com"}')
      const res = await req
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(error).not.toHaveBeenCalled()
    },
  )

  it('las respuestas llevan las cabeceras de helmet', async () => {
    const res = await request(testApp()).get('/api/v1/nada')
    expect(res.headers['strict-transport-security']).toBeDefined()
  })

  it('las cookies llegan leídas a las rutas', async () => {
    const res = await request(testApp())
      .get(`/api/v1/auth${PROBE}`)
      .set('Cookie', 'swipzen_refresh=abc')
    expect(res.body.cookies).toEqual({ swipzen_refresh: 'abc' })
  })
})

describe('CORS', () => {
  it('el origen de la web queda permitido con credenciales', async () => {
    const res = await request(testApp()).get('/api/v1/nada').set('Origin', WEB)
    expect(res.headers['access-control-allow-origin']).toBe(WEB)
    expect(res.headers['access-control-allow-credentials']).toBe('true')
  })

  it('un origen ajeno no queda permitido', async () => {
    const res = await request(testApp()).get('/api/v1/nada').set('Origin', 'https://otro.example')
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('el preflight acepta X-Client', async () => {
    const res = await request(testApp()).options('/api/v1/auth/login').set({
      Origin: WEB,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-client',
    })
    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-origin']).toBe(WEB)
    expect(res.headers['access-control-allow-headers']).toContain('x-client')
  })

  it('la web puede leer el nombre original de una descarga', async () => {
    const res = await request(testApp()).get('/api/v1/nada').set('Origin', WEB)
    expect(res.headers['access-control-expose-headers']).toBe('Content-Disposition')
  })
})

describe('rutas de cada módulo', () => {
  // Con sesión del rol de cada módulo, sigue sirviendo cuando el router agregue su requireRole.
  it.each<[string, Router, Role]>([
    ['/files', filesRouter, 'CANDIDATE'],
    ['/candidates', candidatesRouter, 'CANDIDATE'],
    ['/feed', feedRouter, 'CANDIDATE'],
    ['/jobs', jobDetailRouter, 'CANDIDATE'],
    ['/applications', candidateApplicationsRouter, 'CANDIDATE'],
    ['/employers', employersRouter, 'EMPLOYER'],
    ['/employer/jobs', jobsRouter, 'EMPLOYER'],
    ['/employer', employerApplicationsRouter, 'EMPLOYER'],
    ['/matches', matchesRouter, 'EMPLOYER'],
  ])('%s responde bajo /api/v1', async (prefix, router, role) => {
    router.get(PROBE, (_req, res) => {
      res.json({ prefix })
    })
    const { headers } = await loginAs(role)
    const res = await request(testApp()).get(`/api/v1${prefix}${PROBE}`).set(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ prefix })
  })

  it('/auth responde bajo /api/v1 y recibe el límite de createApp', async () => {
    const res = await request(testApp({ authRateLimit: 7 })).get(`/api/v1/auth${PROBE}`)
    expect(res.body.limit).toBe(7)
  })

  it('sin opciones, el límite de /auth sale de AUTH_RATE_LIMIT', async () => {
    const res = await request(createApp()).get(`/api/v1/auth${PROBE}`)
    expect(res.body.limit).toBe(env.authRateLimit)
  })
})
