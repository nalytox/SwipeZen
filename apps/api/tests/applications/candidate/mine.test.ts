import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { ApplicationStatus } from '../../../src/generated/prisma/client'
import { applyTransition } from '../../../src/modules/applications/application-status'
import { loginWithoutProfile, type AuthHeaders } from '../../candidates/helpers'
import { createJobs, getFeed, type JobChanges } from '../../feed/helpers'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import { createApplication, createResume } from '../../helpers/factories'
import { raceWhile } from '../../jobs/helpers'
import { app, apply, APPLICATIONS, setup, stored, StrictApplicationSchema } from './helpers'

const MINE = `${APPLICATIONS}/mine`
const ALL_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'MATCH'] as const

function getMine(headers: AuthHeaders, query: object = {}) {
  return request(app).get(MINE).query(query).set(headers)
}

function getOne(headers: AuthHeaders, id: string) {
  return request(app).get(`${APPLICATIONS}/${id}`).set(headers)
}

function withdraw(headers: AuthHeaders, id: string) {
  return request(app).post(`${APPLICATIONS}/${id}/withdraw`).set(headers)
}

function ids(applications: { id: string }[]) {
  return applications.map(({ id }) => id)
}

function storedApplication(id: string) {
  return testPrisma.application.findUniqueOrThrow({ where: { id } })
}

async function applicationIn(status: ApplicationStatus, jobChanges: JobChanges = {}) {
  const { headers, profileId } = await loginAs('CANDIDATE')
  const resume = await createResume(profileId, { isCurrent: true })
  const [job] = await createJobs([jobChanges])
  const application = await createApplication({
    candidateId: profileId,
    jobOfferId: job!.id,
    resumeId: resume.id,
    status,
  })
  return { headers, application, job: job! }
}

// Una postulación del mismo candidato por cada fila.
async function applicationsWith(
  rows: { id?: string; status?: ApplicationStatus; submittedAt?: Date }[],
) {
  const { headers, profileId } = await loginAs('CANDIDATE')
  const resume = await createResume(profileId, { isCurrent: true })
  const jobs = await createJobs(rows.map(() => ({})))
  const applications = await testPrisma.application.createManyAndReturn({
    data: rows.map((row, index) => ({
      ...row,
      candidateId: profileId,
      resumeId: resume.id,
      jobOfferId: jobs[index]!.id,
    })),
  })
  return { headers, applications }
}

// La postulación sigue siendo de la persona aunque la oferta ya no esté abierta.
const CLOSED_JOBS: [string, JobChanges][] = [
  ['pausada', { status: 'PAUSED' }],
  ['cerrada', { status: 'CLOSED' }],
  ['borrada', { status: 'CLOSED', deletedAt: new Date() }],
]

describe('GET /applications/mine', () => {
  it('trae las propias, de la más reciente a la más antigua', async () => {
    const day = (date: number) => new Date(Date.UTC(2026, 0, date))
    const { headers } = await applicationsWith([
      { id: '00000000-0000-4000-8000-000000000004', submittedAt: day(1) },
      { id: '00000000-0000-4000-8000-000000000001', submittedAt: day(3) },
      { id: '00000000-0000-4000-8000-000000000002', submittedAt: day(2) },
      { id: '00000000-0000-4000-8000-000000000003', submittedAt: day(2) },
    ])
    await applicationIn('PENDING')
    const res = await getMine(headers)
    expect(res.status).toBe(200)
    expect(ids(res.body)).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000003',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000004',
    ])
  })

  it('cada una trae solo la vista del candidato', async () => {
    const { headers, application, job } = await applicationIn('ACCEPTED')
    const decidedAt = new Date('2026-01-20T12:00:00.000Z')
    await testPrisma.application.update({
      where: { id: application.id },
      data: { decidedAt, coverLetter: 'Privada' },
    })
    const { body } = await getMine(headers).expect(200)
    expect(StrictApplicationSchema.array().parse(body)).toMatchObject([
      {
        id: application.id,
        status: 'ACCEPTED',
        submittedAt: application.submittedAt.toISOString(),
        decidedAt: decidedAt.toISOString(),
        jobOffer: { id: job.id, title: job.title },
      },
    ])
  })

  it.each(ALL_STATUSES)('con ?status=%s trae solo esas', async (status) => {
    const { headers, applications } = await applicationsWith(
      ALL_STATUSES.map((status) => ({ status })),
    )
    expect((await getMine(headers).expect(200)).body).toHaveLength(ALL_STATUSES.length)
    const { body } = await getMine(headers, { status }).expect(200)
    expect(ids(body)).toEqual(ids(applications.filter((row) => row.status === status)))
  })

  it.each(['OTRO', ''])('un estado que no existe (%j) da 400', async (status) => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await getMine(headers, { status })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'status' }],
    })
  })

  it.each(CLOSED_JOBS)('incluye la de una oferta %s', async (_case, jobChanges) => {
    const { headers, application } = await applicationIn('PENDING', jobChanges)
    expect(ids((await getMine(headers).expect(200)).body)).toEqual([application.id])
  })

  it('sin perfil da una lista vacía', async () => {
    await applicationIn('PENDING')
    const { headers } = await loginWithoutProfile()
    expect((await getMine(headers).expect(200)).body).toEqual([])
  })
})

describe('GET /applications/:id', () => {
  it('trae la propia, solo con la vista del candidato', async () => {
    const { headers, application, job } = await applicationIn('PENDING')
    const res = await getOne(headers, application.id)
    expect(res.status).toBe(200)
    expect(StrictApplicationSchema.parse(res.body)).toMatchObject({
      id: application.id,
      status: 'PENDING',
      submittedAt: application.submittedAt.toISOString(),
      decidedAt: null,
      jobOffer: { id: job.id, title: job.title },
    })
  })

  it.each(CLOSED_JOBS)('trae la de una oferta %s', async (_case, jobChanges) => {
    const { headers, application } = await applicationIn('PENDING', jobChanges)
    expect((await getOne(headers, application.id).expect(200)).body.id).toBe(application.id)
  })
})

describe('POST /applications/:id/withdraw', () => {
  it.each(['PENDING', 'ACCEPTED'] as const)('retira una %s', async (status) => {
    const { headers, application, job } = await applicationIn(status)
    const res = await withdraw(headers, application.id)
    expect(res.status).toBe(200)
    expect(StrictApplicationSchema.parse(res.body)).toMatchObject({
      id: application.id,
      status: 'WITHDRAWN',
      jobOffer: { id: job.id },
    })
    expect((await storedApplication(application.id)).status).toBe('WITHDRAWN')
  })

  it.each(['REJECTED', 'WITHDRAWN', 'MATCH'] as const)(
    'desde %s da 409 y no cambia nada',
    async (status) => {
      const { headers, application } = await applicationIn(status)
      const res = await withdraw(headers, application.id)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('INVALID_TRANSITION')
      expect(await storedApplication(application.id)).toEqual(application)
    },
  )

  it.each(CLOSED_JOBS)('retira la de una oferta %s', async (_case, jobChanges) => {
    const { headers, application } = await applicationIn('PENDING', jobChanges)
    expect((await withdraw(headers, application.id).expect(200)).body.status).toBe('WITHDRAWN')
  })

  it('conserva la fecha en que la empresa la aceptó', async () => {
    const { headers, application } = await applicationIn('ACCEPTED')
    const decidedAt = new Date('2026-01-20T12:00:00.000Z')
    await testPrisma.application.update({ where: { id: application.id }, data: { decidedAt } })
    const { body } = await withdraw(headers, application.id).expect(200)
    expect(body.decidedAt).toBe(decidedAt.toISOString())
  })

  it('conserva las respuestas, la carta y el CV, y la oferta no vuelve', async () => {
    const { headers, jobOfferId, input } = await setup()
    const { id } = (await apply(headers, input).expect(201)).body
    const before = await stored(jobOfferId)
    await withdraw(headers, id).expect(200)
    expect(await stored(jobOfferId)).toEqual({
      ...before,
      applications: [
        { ...before.applications[0], status: 'WITHDRAWN', updatedAt: expect.any(Date) },
      ],
    })
    // La base conserva ofertas de otros tests.
    const { items } = (await getFeed(headers).expect(200)).body
    expect(ids(items)).not.toContain(jobOfferId)
    const pending = await request(app).get('/api/v1/feed/pending').set(headers).expect(200)
    expect(pending.body).toEqual([])
  })

  it('de dos retiros a la vez, uno responde 200 y el otro 409', async () => {
    const { headers, application } = await applicationIn('PENDING')
    const results = await raceWhile(
      (tx) =>
        tx.$queryRaw`SELECT 1 FROM applications WHERE id = ${application.id}::uuid FOR UPDATE`,
      [withdraw(headers, application.id), withdraw(headers, application.id)],
    )
    expect(results.map((res) => res.status).sort()).toEqual([200, 409])
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('INVALID_TRANSITION')
    expect((await storedApplication(application.id)).status).toBe('WITHDRAWN')
  })

  it('si la empresa la rechaza en ese momento, da 409 y queda rechazada', async () => {
    const { headers, application } = await applicationIn('PENDING')
    const [res] = await raceWhile(
      (tx) => applyTransition(tx, application.id, 'REJECT'),
      [withdraw(headers, application.id)],
    )
    expect(res!.status).toBe(409)
    expect(res!.body.error.code).toBe('INVALID_TRANSITION')
    expect((await storedApplication(application.id)).status).toBe('REJECTED')
  })
})

describe.each([
  ['GET /applications/:id', getOne],
  ['POST /applications/:id/withdraw', withdraw],
])('%s con una que no es suya', (_name, call) => {
  it('ajena, sin perfil, inexistente o con id mal formado da 404', async () => {
    const { application } = await applicationIn('PENDING')
    const { headers } = await loginAs('CANDIDATE')
    const responses = [
      await call(headers, application.id),
      await call((await loginWithoutProfile()).headers, application.id),
      await call(headers, randomUUID()),
      await call(headers, 'no-es-un-id'),
    ]
    for (const res of responses) {
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
    }
    expect(await storedApplication(application.id)).toEqual(application)
  })

  // Un 409 revelaría que existe.
  it('ajena que ya no se puede retirar también da 404', async () => {
    const { application } = await applicationIn('REJECTED')
    const { headers } = await loginAs('CANDIDATE')
    expect((await call(headers, application.id)).status).toBe(404)
  })
})

describe.each([
  ['GET', 'mine', () => MINE],
  ['GET', ':id', (id: string) => `${APPLICATIONS}/${id}`],
  ['POST', ':id/withdraw', (id: string) => `${APPLICATIONS}/${id}/withdraw`],
] as const)('%s /applications/%s sin permiso', (method, _path, url) => {
  it('sin sesión da 401 y a una empresa, 403', async () => {
    const { application } = await applicationIn('PENDING')
    const call = () => request(app)[method === 'GET' ? 'get' : 'post'](url(application.id))
    const anonymous = await call()
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await call().set((await loginAs('EMPLOYER')).headers)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
    expect(await storedApplication(application.id)).toEqual(application)
  })
})
