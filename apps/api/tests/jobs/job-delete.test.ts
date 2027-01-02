import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { testPrisma } from '../helpers/db'
import {
  createApplication,
  createCandidate,
  createJobOffer,
  createResume,
} from '../helpers/factories'
import { createOwnJob, raceWhile, storedJob } from './helpers'

const app = testApp()

function remove(id: string) {
  return request(app).delete(`/api/v1/employer/jobs/${id}`)
}

async function createApplicant() {
  const candidate = await createCandidate()
  const resume = await createResume(candidate.id, { isCurrent: true })
  return { candidateId: candidate.id, resumeId: resume.id }
}

function storedApplication(id: string) {
  return testPrisma.application.findUniqueOrThrow({ where: { id }, include: { review: true } })
}

describe('DELETE /employer/jobs/:id', () => {
  it('sin postulaciones la elimina con sus preguntas', async () => {
    const { headers, job } = await createOwnJob()
    const { candidateId } = await createApplicant()
    await testPrisma.jobQuestion.create({
      data: { jobOfferId: job.id, position: 1, text: '¿Tienes licencia de conducir?' },
    })
    await testPrisma.jobSwipe.create({
      data: { candidateId, jobOfferId: job.id, direction: 'RIGHT' },
    })
    const res = await remove(job.id).set(headers)
    expect(res.status).toBe(204)
    expect(res.text).toBe('')
    expect(await storedJob(job.id)).toBeNull()
    expect(await testPrisma.jobQuestion.count({ where: { jobOfferId: job.id } })).toBe(0)
    expect(await testPrisma.jobSwipe.count({ where: { jobOfferId: job.id } })).toBe(0)
  })

  it.each([
    ['aceptada', 'ACCEPTED'],
    ['rechazada', 'REJECTED'],
    ['retirada', 'WITHDRAWN'],
  ] as const)(
    'con una postulación %s queda cerrada y marcada como borrada',
    async (_case, status) => {
      const { headers, job } = await createOwnJob()
      const application = await createApplication({
        ...(await createApplicant()),
        jobOfferId: job.id,
        status,
      })
      const before = Date.now()
      const res = await remove(job.id).set(headers)
      expect(res.status).toBe(204)
      expect(res.text).toBe('')
      const deleted = await storedJob(job.id)
      expect(deleted).toEqual({
        ...job,
        status: 'CLOSED',
        deletedAt: expect.any(Date),
        updatedAt: expect.any(Date),
      })
      expect(deleted!.deletedAt!.getTime()).toBeGreaterThanOrEqual(before)
      expect(deleted!.deletedAt!.getTime()).toBeLessThanOrEqual(Date.now())
      expect(await testPrisma.application.findUnique({ where: { id: application.id } })).toEqual(
        application,
      )
    },
  )

  it('quien esperaba respuesta queda rechazado y la empresa deja de ver su CV', async () => {
    const { headers, job } = await createOwnJob()
    const applicant = await createApplicant()
    const { id } = await createApplication({ ...applicant, jobOfferId: job.id, status: 'PENDING' })
    const { fileId } = await testPrisma.resume.findUniqueOrThrow({
      where: { id: applicant.resumeId },
    })
    const other = await createJobOffer(job.employerId)
    const elsewhere = await createApplication({
      ...(await createApplicant()),
      jobOfferId: other.id,
      status: 'PENDING',
    })
    const before = Date.now()

    await remove(job.id).set(headers).expect(204)

    const rejected = await storedApplication(id)
    expect(rejected).toMatchObject({ status: 'REJECTED', review: { decision: 'REJECT' } })
    expect(rejected.review!.employerId).toBe(job.employerId)
    expect(rejected.decidedAt!.getTime()).toBeGreaterThanOrEqual(before)
    const res = await request(app).get(`/api/v1/files/${fileId}`).set(headers)
    expect(res.status).toBe(403)
    expect(await storedApplication(elsewhere.id)).toMatchObject({ status: 'PENDING' })
  })

  it('si alguien postula mientras se borra, la postulación se conserva y recibe respuesta', async () => {
    const { headers, job } = await createOwnJob()
    const applicant = await createApplicant()
    const [res] = await raceWhile(
      (tx) => tx.application.create({ data: { ...applicant, jobOfferId: job.id } }),
      [remove(job.id).set(headers)],
    )
    expect(res!.status).toBe(204)
    expect(await storedJob(job.id)).toMatchObject({ status: 'CLOSED', deletedAt: expect.any(Date) })
    const applications = await testPrisma.application.findMany({ where: { jobOfferId: job.id } })
    expect(applications).toMatchObject([{ status: 'REJECTED' }])
  })

  it.each([
    ['retira su postulación', 'WITHDRAWN'],
    ['es aceptado', 'ACCEPTED'],
  ] as const)('si alguien %s mientras se borra, eso se respeta', async (_case, status) => {
    const { headers, job } = await createOwnJob()
    const { id } = await createApplication({
      ...(await createApplicant()),
      jobOfferId: job.id,
      status: 'PENDING',
    })
    const [res] = await raceWhile(
      (tx) => tx.application.update({ where: { id }, data: { status } }),
      [remove(job.id).set(headers)],
    )
    expect(res!.status).toBe(204)
    expect(await storedApplication(id)).toMatchObject({ status, review: null })
  })

  it('una evaluación y el borrado a la vez terminan los dos, con una sola respuesta', async () => {
    const { headers, job } = await createOwnJob()
    const { id } = await createApplication({
      ...(await createApplicant()),
      jobOfferId: job.id,
      status: 'PENDING',
    })
    const [removed, reviewed] = await raceWhile(
      (tx) => tx.$queryRaw`SELECT 1 FROM job_offers WHERE id = ${job.id}::uuid FOR UPDATE`,
      [
        remove(job.id).set(headers),
        request(app)
          .post(`/api/v1/employer/applications/${id}/review`)
          .set(headers)
          .send({ decision: 'ACCEPT' }),
      ],
    )
    expect(removed!.status).toBe(204)
    const stored = await storedApplication(id)
    // El orden en que toman la oferta no está fijado: valen las dos salidas, ninguna mezclada.
    if (reviewed!.status === 200) {
      expect(stored).toMatchObject({ status: 'ACCEPTED', review: { decision: 'ACCEPT' } })
    } else {
      expect(reviewed!.body.error.code).toBe('ALREADY_REVIEWED')
      expect(stored).toMatchObject({ status: 'REJECTED', review: { decision: 'REJECT' } })
    }
  })
})
