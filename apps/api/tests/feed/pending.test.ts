import { randomUUID } from 'node:crypto'
import { PendingOfferSchema, type PendingOffer } from '@swipzen/shared/candidate'
import { JobOfferCardSchema } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { ApplicationStatus, SwipeDirection } from '../../src/generated/prisma/client'
import { loginWithoutProfile, type AuthHeaders } from '../candidates/helpers'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createApplication, createResume } from '../helpers/factories'
import { raceWhile } from '../jobs/helpers'
import { app, createJobs, getFeed, type JobChanges } from './helpers'

const PENDING = '/api/v1/feed/pending'
const StrictPendingSchema = PendingOfferSchema.extend({
  offer: JobOfferCardSchema.strict(),
}).strict()

function getPending(headers: AuthHeaders) {
  return request(app).get(PENDING).set(headers)
}

function discard(headers: AuthHeaders, id: string) {
  return request(app).post(`${PENDING}/${id}/discard`).set(headers)
}

async function pendingIds(headers: AuthHeaders) {
  const pending: PendingOffer[] = (await getPending(headers).expect(200)).body
  return pending.map(({ offer }) => offer.id)
}

async function setup(changes: JobChanges = {}, direction: SwipeDirection = 'RIGHT') {
  const { headers, profileId } = await loginAs('CANDIDATE')
  const [job] = await createJobs([changes])
  const jobId = job!.id
  await testPrisma.jobSwipe.create({
    data: { candidateId: profileId, jobOfferId: jobId, direction },
  })
  return { headers, profileId, jobId }
}

async function apply(candidateId: string, jobOfferId: string, status: ApplicationStatus) {
  const { id: resumeId } = await createResume(candidateId, { isCurrent: true })
  await createApplication({ candidateId, jobOfferId, resumeId, status })
}

function storedSwipes(jobOfferId: string) {
  return testPrisma.jobSwipe.findMany({
    where: { jobOfferId },
    select: { candidateId: true, direction: true },
  })
}

const UNAVAILABLE: [string, JobChanges][] = [
  ['pausada', { status: 'PAUSED' }],
  ['cerrada', { status: 'CLOSED' }],
  ['borrada', { status: 'CLOSED', deletedAt: new Date() }],
  ['activa con borrado lógico', { deletedAt: new Date() }],
]

describe('GET /feed/pending', () => {
  it('trae las que le interesaron, de la más reciente a la más antigua', async () => {
    const { headers, profileId } = await loginAs('CANDIDATE')
    const jobs = await createJobs([{}, {}, {}, {}])
    const [oldest, newest, tieLow, tieHigh] = jobs.map((job) => job.id)
    const swipes = [
      { jobOfferId: oldest!, day: 1, id: randomUUID() },
      { jobOfferId: newest!, day: 3, id: randomUUID() },
      { jobOfferId: tieLow!, day: 2, id: '00000000-0000-4000-8000-000000000001' },
      { jobOfferId: tieHigh!, day: 2, id: '00000000-0000-4000-8000-000000000002' },
    ]
    await testPrisma.jobSwipe.createMany({
      data: swipes.map(({ day, ...swipe }) => ({
        ...swipe,
        candidateId: profileId,
        direction: 'RIGHT' as const,
        createdAt: new Date(Date.UTC(2026, 0, day)),
      })),
    })
    const res = await getPending(headers)
    expect(res.status).toBe(200)
    const pending = StrictPendingSchema.array().parse(res.body)
    expect(pending.map(({ offer }) => offer.id)).toEqual([newest, tieHigh, tieLow, oldest])
    expect(pending.every(({ isOpen }) => isOpen)).toBe(true)
  })

  it.each(UNAVAILABLE)('una oferta %s sigue en la lista como no disponible', async (_case, job) => {
    const { headers, jobId } = await setup(job)
    const res = await getPending(headers)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject([{ offer: { id: jobId }, isOpen: false }])
  })

  it('no trae las descartadas ni las de otra persona', async () => {
    const { headers } = await setup({}, 'LEFT')
    await setup()
    expect(await pendingIds(headers)).toEqual([])
  })

  it.each<ApplicationStatus>(['PENDING', 'WITHDRAWN'])(
    'no trae una oferta con una postulación %s, y a otra persona sí',
    async (status) => {
      const { headers, profileId, jobId } = await setup()
      const other = await loginAs('CANDIDATE')
      await testPrisma.jobSwipe.create({
        data: { candidateId: other.profileId, jobOfferId: jobId, direction: 'RIGHT' },
      })
      await apply(profileId, jobId, status)
      expect(await pendingIds(headers)).toEqual([])
      expect(await pendingIds(other.headers)).toEqual([jobId])
    },
  )

  it('sin perfil da una lista vacía', async () => {
    const { headers } = await loginWithoutProfile()
    expect(await pendingIds(headers)).toEqual([])
  })

  it('sin sesión da 401 y a una empresa, 403', async () => {
    const anonymous = await request(app).get(PENDING)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await getPending((await loginAs('EMPLOYER')).headers)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
  })
})

describe('POST /feed/pending/:id/discard', () => {
  it('la saca de la lista, no vuelve al mazo y no toca las demás', async () => {
    const { headers, profileId, jobId } = await setup()
    const other = await loginAs('CANDIDATE')
    const [kept] = await createJobs([{}])
    await testPrisma.jobSwipe.createMany({
      data: [
        { candidateId: profileId, jobOfferId: kept!.id, direction: 'RIGHT' },
        { candidateId: other.profileId, jobOfferId: jobId, direction: 'RIGHT' },
      ],
    })
    const res = await discard(headers, jobId)
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    expect(await pendingIds(headers)).toEqual([kept!.id])
    expect(await pendingIds(other.headers)).toEqual([jobId])
    const feed = await getFeed(headers).expect(200)
    expect(feed.body.items.map((job: { id: string }) => job.id)).not.toContain(jobId)
  })

  it.each(UNAVAILABLE)('una oferta %s también se descarta', async (_case, job) => {
    const { headers, profileId, jobId } = await setup(job)
    await discard(headers, jobId).expect(204)
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'LEFT' }])
    expect(await pendingIds(headers)).toEqual([])
  })

  it('la segunda vez da 404', async () => {
    const { headers, profileId, jobId } = await setup()
    await discard(headers, jobId).expect(204)
    const res = await discard(headers, jobId)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'LEFT' }])
  })

  it('una de otra persona da 404 y no la cambia', async () => {
    const { profileId, jobId } = await setup()
    const res = await discard((await loginAs('CANDIDATE')).headers, jobId)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'RIGHT' }])
  })

  it('una que ya había descartado en el mazo da 404', async () => {
    const { headers, profileId, jobId } = await setup({}, 'LEFT')
    const res = await discard(headers, jobId)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'LEFT' }])
  })

  it.each<ApplicationStatus>(['PENDING', 'WITHDRAWN'])(
    'una con postulación %s da 404 y no cambia',
    async (status) => {
      const { headers, profileId, jobId } = await setup()
      await apply(profileId, jobId, status)
      const res = await discard(headers, jobId)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
      expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'RIGHT' }])
    },
  )

  it('mientras se guarda la postulación da 404 y no cambia', async () => {
    const { headers, profileId, jobId } = await setup()
    const { id: resumeId } = await createResume(profileId, { isCurrent: true })
    // Los mismos pasos que al postular: primero la postulación y después el swipe.
    const [res] = await raceWhile(
      async (tx) => {
        await tx.application.create({
          data: { candidateId: profileId, jobOfferId: jobId, resumeId },
        })
        await tx.jobSwipe.update({
          where: { candidateId_jobOfferId: { candidateId: profileId, jobOfferId: jobId } },
          data: { direction: 'RIGHT' },
        })
      },
      [discard(headers, jobId)],
    )
    expect(res!.status).toBe(404)
    expect(res!.body.error.code).toBe('NOT_FOUND')
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'RIGHT' }])
  })

  it.each([
    ['que no existe', randomUUID()],
    ['mal formado', 'abc'],
  ])('un id %s da 404', async (_case, id) => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await discard(headers, id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it('sin sesión da 401 y a una empresa, 403', async () => {
    const { profileId, jobId } = await setup()
    const anonymous = await request(app).post(`${PENDING}/${jobId}/discard`)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await discard((await loginAs('EMPLOYER')).headers, jobId)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
    expect(await storedSwipes(jobId)).toEqual([{ candidateId: profileId, direction: 'RIGHT' }])
  })
})
