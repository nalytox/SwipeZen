import { JobOfferSummarySchema } from '@swipzen/shared/employer'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { ApplicationStatus } from '../../src/generated/prisma/client'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import {
  createApplication,
  createCandidate,
  createJobOffer,
  createResume,
} from '../helpers/factories'
import { createOwnJob } from './helpers'

const app = testApp()
const JOBS = '/api/v1/employer/jobs'

const none = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 }

function list(headers: Record<string, string> = {}) {
  return request(app).get(JOBS).set(headers)
}

async function apply(jobOfferId: string, statuses: ApplicationStatus[]) {
  for (const status of statuses) {
    const { id: candidateId } = await createCandidate()
    const { id: resumeId } = await createResume(candidateId, { isCurrent: true })
    await createApplication({ candidateId, jobOfferId, resumeId, status })
  }
}

async function addJob(employerId: string, changes: { id?: string; createdAt: Date }) {
  const { id } = await createJobOffer(employerId)
  return testPrisma.jobOffer.update({ where: { id }, data: changes })
}

describe('GET /employer/jobs', () => {
  it('sin sesión da 401', async () => {
    const res = await list()
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('un candidato recibe 403', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await list(headers)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('FORBIDDEN')
  })

  it('cuenta cada estado en su oferta, sin campos de más', async () => {
    const { headers, profileId } = await loginAs('EMPLOYER')
    const busy = await addJob(profileId, { createdAt: new Date('2026-03-02') })
    const other = await addJob(profileId, { createdAt: new Date('2026-03-01') })
    await apply(busy.id, [
      'PENDING',
      'PENDING',
      'PENDING',
      'PENDING',
      'PENDING',
      'ACCEPTED',
      'ACCEPTED',
      'ACCEPTED',
      'ACCEPTED',
      'REJECTED',
      'REJECTED',
      'REJECTED',
      'WITHDRAWN',
      'WITHDRAWN',
      'MATCH',
    ])
    await apply(other.id, ['PENDING', 'MATCH', 'MATCH'])

    const res = await list(headers)

    expect(res.status).toBe(200)
    expect(JobOfferSummarySchema.strict().array().safeParse(res.body).success).toBe(true)
    expect(res.body).toEqual([
      {
        id: busy.id,
        title: busy.title,
        status: 'ACTIVE',
        counts: { PENDING: 5, ACCEPTED: 4, REJECTED: 3, WITHDRAWN: 2, MATCH: 1 },
      },
      {
        id: other.id,
        title: other.title,
        status: 'ACTIVE',
        counts: { ...none, PENDING: 1, MATCH: 2 },
      },
    ])
  })

  it('una oferta sin postulaciones trae los cinco estados en cero', async () => {
    const { headers, job } = await createOwnJob({ status: 'DRAFT', publishedAt: null })
    const res = await list(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ id: job.id, title: job.title, status: 'DRAFT', counts: none }])
  })

  it('no trae las ofertas de otra empresa ni las borradas', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED' })
    const deleted = await createJobOffer(job.employerId)
    await testPrisma.jobOffer.update({
      where: { id: deleted.id },
      data: { status: 'CLOSED', deletedAt: new Date() },
    })
    const stranger = await createOwnJob()
    await apply(stranger.job.id, ['PENDING'])

    const res = await list(headers)

    expect(res.status).toBe(200)
    expect(res.body).toEqual([{ id: job.id, title: job.title, status: 'CLOSED', counts: none }])
  })

  it('ordena de la más reciente a la más antigua y desempata por id', async () => {
    const { headers, profileId } = await loginAs('EMPLOYER')
    const sameDate = new Date('2026-03-02')
    // Se guardan al revés de como deben salir: sin el orden pedido, la base no los acierta.
    const low = '00000000-0000-4000-8000-000000000001'
    const high = '00000000-0000-4000-8000-000000000002'
    const oldest = await addJob(profileId, { createdAt: new Date('2026-03-01') })
    await addJob(profileId, { id: low, createdAt: sameDate })
    await addJob(profileId, { id: high, createdAt: sameDate })
    const newest = await addJob(profileId, { createdAt: new Date('2026-03-03') })

    const res = await list(headers)

    expect(res.body.map((job: { id: string }) => job.id)).toEqual([newest.id, high, low, oldest.id])
  })

  it('una cuenta sin perfil de empresa recibe una lista vacía', async () => {
    const { headers, profileId } = await loginAs('EMPLOYER')
    await testPrisma.employerProfile.delete({ where: { id: profileId } })
    await createOwnJob()
    const res = await list(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })
})
