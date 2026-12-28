import { randomUUID } from 'node:crypto'
import type { ReviewDecision } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { ApplicationStatus } from '../../../src/generated/prisma/client'
import { applyTransition } from '../../../src/modules/applications/application-status'
import type { AuthHeaders } from '../../candidates/helpers'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import { createOwnJob, raceWhile } from '../../jobs/helpers'
import { app, applicant } from './helpers'

const DECISIONS = [
  ['ACCEPT', 'ACCEPTED'],
  ['REJECT', 'REJECTED'],
] as const

function review(headers: AuthHeaders, id: string, body: object = { decision: 'ACCEPT' }) {
  return request(app).post(`/api/v1/employer/applications/${id}/review`).set(headers).send(body)
}

async function pending() {
  const { headers, job } = await createOwnJob()
  const application = await applicant(job.id)
  return { headers, job, application }
}

// Lo que una evaluación puede cambiar en la base.
async function stored(id: string) {
  return testPrisma.application.findUniqueOrThrow({
    where: { id },
    select: {
      status: true,
      decidedAt: true,
      updatedAt: true,
      review: { select: { employerId: true, decision: true, updatedAt: true } },
    },
  })
}

function withdraw(headers: AuthHeaders, id: string) {
  return request(app).post(`/api/v1/applications/${id}/withdraw`).set(headers)
}

describe('POST /employer/applications/:id/review', () => {
  it.each(DECISIONS)('con %s la deja %s y guarda la evaluación', async (decision, status) => {
    const { headers, job, application } = await pending()
    const start = Date.now()
    const res = await review(headers, application.id, { decision })
    expect(res.status).toBe(200)
    const view = await request(app)
      .get(`/api/v1/employer/applications/${application.id}`)
      .set(headers)
      .expect(200)
    expect(res.body).toEqual(view.body)
    expect(res.body).toMatchObject({ id: application.id, status })
    const saved = await stored(application.id)
    expect(saved.status).toBe(status)
    expect(saved.decidedAt!.getTime()).toBeGreaterThanOrEqual(start)
    expect(saved.decidedAt!.getTime()).toBeLessThanOrEqual(Date.now())
    expect(res.body.decidedAt).toBe(saved.decidedAt!.toISOString())
    expect(saved.review).toMatchObject({ employerId: job.employerId, decision })
  })

  // D-008: la postulación no se pierde por borrar la oferta.
  it('se puede evaluar aunque la oferta se haya borrado', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED', deletedAt: new Date() })
    const { id } = await applicant(job.id)
    const res = await review(headers, id)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ACCEPTED')
  })

  it.each<[ReviewDecision, ReviewDecision]>([
    ['ACCEPT', 'ACCEPT'],
    ['ACCEPT', 'REJECT'],
    ['REJECT', 'REJECT'],
    ['REJECT', 'ACCEPT'],
  ])('tras %s, un %s da 409 y no cambia nada', async (first, second) => {
    const { headers, application } = await pending()
    await review(headers, application.id, { decision: first }).expect(200)
    const before = await stored(application.id)
    const res = await review(headers, application.id, { decision: second })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('ALREADY_REVIEWED')
    expect(await stored(application.id)).toEqual(before)
  })

  it('de dos evaluaciones a la vez, una se guarda y la otra recibe 409', async () => {
    const { headers, application } = await pending()
    // El bloqueo deja leer: las dos peticiones llegan a insertar antes de seguir.
    const results = await raceWhile(
      (tx) => tx.$executeRaw`LOCK TABLE application_reviews IN SHARE MODE`,
      DECISIONS.map(([decision]) => review(headers, application.id, { decision })),
    )
    expect(results.map((res) => res.status).sort()).toEqual([200, 409])
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('ALREADY_REVIEWED')
    const saved = await stored(application.id)
    const [, status] = DECISIONS.find(([decision]) => decision === saved.review!.decision)!
    expect(saved.status).toBe(status)
    expect(results.find((res) => res.status === 200)!.body.status).toBe(status)
  })

  it.each(DECISIONS)('%s a una retirada da 409 y no deja evaluación', async (decision) => {
    const { headers, application } = await pending()
    await withdraw(application.candidateHeaders, application.id).expect(200)
    const before = await stored(application.id)
    const res = await review(headers, application.id, { decision })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('INVALID_TRANSITION')
    expect(await stored(application.id)).toEqual(before)
    expect(before.review).toBeNull()
  })

  it('si la persona se retira en ese momento, da 409 y no deja evaluación', async () => {
    const { headers, application } = await pending()
    const [res] = await raceWhile(
      (tx) => applyTransition(tx, application.id, 'WITHDRAW'),
      [review(headers, application.id)],
    )
    expect(res!.status).toBe(409)
    expect(res!.body.error.code).toBe('INVALID_TRANSITION')
    expect(await stored(application.id)).toMatchObject({ status: 'WITHDRAWN', review: null })
  })

  it('aceptada y después retirada da 409 ALREADY_REVIEWED', async () => {
    const { headers, application } = await pending()
    await review(headers, application.id).expect(200)
    await withdraw(application.candidateHeaders, application.id).expect(200)
    const before = await stored(application.id)
    const res = await review(headers, application.id)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('ALREADY_REVIEWED')
    expect(await stored(application.id)).toEqual(before)
  })

  // Un 409 revelaría que existe.
  it.each<ApplicationStatus>(['PENDING', 'WITHDRAWN'])(
    'de otra empresa en %s da 404 y no cambia',
    async (status) => {
      const { job } = await createOwnJob()
      const { id } = await applicant(job.id, { status })
      const before = await stored(id)
      const res = await review((await loginAs('EMPLOYER')).headers, id)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
      expect(await stored(id)).toEqual(before)
    },
  )

  it('ya evaluada, a otra empresa le da 404', async () => {
    const { headers, application } = await pending()
    await review(headers, application.id).expect(200)
    const res = await review((await loginAs('EMPLOYER')).headers, application.id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it.each([randomUUID(), 'no-es-un-id'])('%s da 404', async (id) => {
    const res = await review((await loginAs('EMPLOYER')).headers, id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it.each([{}, { decision: 'OTRA' }, { decision: 'ACCEPTED' }, { decision: null }])(
    'con %j da 400 y no cambia nada',
    async (body) => {
      const { headers, application } = await pending()
      const before = await stored(application.id)
      const res = await review(headers, application.id, body)
      expect(res.status).toBe(400)
      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'decision' }],
      })
      expect(await stored(application.id)).toEqual(before)
    },
  )

  it('sin sesión da 401 y a un candidato, 403', async () => {
    const { application } = await pending()
    const before = await stored(application.id)
    const anonymous = await review({} as AuthHeaders, application.id)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const candidate = await review(application.candidateHeaders, application.id)
    expect(candidate.status).toBe(403)
    expect(candidate.body.error.code).toBe('FORBIDDEN')
    expect(await stored(application.id)).toEqual(before)
  })
})
