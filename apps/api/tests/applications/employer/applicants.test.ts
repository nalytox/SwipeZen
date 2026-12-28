import { randomUUID } from 'node:crypto'
import { ApplicationForEmployerSchema, type Paginated } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { ApplicationStatus } from '../../../src/generated/prisma/client'
import type { AuthHeaders } from '../../candidates/helpers'
import { testApp } from '../../helpers/app'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import {
  createApplication,
  createFile,
  createJobOffer,
  createResume,
} from '../../helpers/factories'
import { createOwnJob } from '../../jobs/helpers'
import { createQuestion } from '../candidate/helpers'

const app = testApp()
const ALL_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'MATCH'] as const
const PHONE = '+56 9 8765 4321'

// Estricto también por fuera y en la oferta: un campo de más hace fallar el parse.
const StrictSchema = ApplicationForEmployerSchema.extend({
  jobOffer: ApplicationForEmployerSchema.shape.jobOffer.strict(),
}).strict()

function listApplicants(headers: AuthHeaders, jobId: string, query: object = {}) {
  return request(app).get(`/api/v1/employer/jobs/${jobId}/applications`).query(query).set(headers)
}

function getApplication(headers: AuthHeaders, id: string) {
  return request(app).get(`/api/v1/employer/applications/${id}`).set(headers)
}

function ids(applications: { id: string }[]) {
  return applications.map(({ id }) => id)
}

function day(date: number) {
  return new Date(Date.UTC(2026, 0, date))
}

async function applicant(
  jobOfferId: string,
  {
    id,
    status = 'PENDING',
    submittedAt,
  }: { id?: string; status?: ApplicationStatus; submittedAt?: Date } = {},
) {
  const { profileId, userId } = await loginAs('CANDIDATE')
  const resume = await createResume(profileId, { isCurrent: true })
  const application = await createApplication({
    candidateId: profileId,
    jobOfferId,
    resumeId: resume.id,
    status,
  })
  const stored = await testPrisma.application.update({
    where: { id: application.id },
    data: { id, submittedAt },
  })
  return { ...stored, profileId, userId, resume }
}

async function fullApplication() {
  const { headers, job } = await createOwnJob()
  const first = await createQuestion(job.id, 1)
  const second = await createQuestion(job.id, 2, { isRequired: false })
  const application = await applicant(job.id)
  const email = `contacto-${randomUUID()}@secreto.test`
  await testPrisma.user.update({ where: { id: application.userId }, data: { email } })
  const photo = await createFile(application.userId, 'PHOTO')
  const profile = {
    firstName: 'Maira',
    lastName: 'Solbrisa',
    city: 'Rancagua',
    region: "O'Higgins",
    country: 'Chile',
    profession: 'Analista',
    areaOfInterest: 'Tecnología y datos',
    skills: ['SQL', 'Excel'],
    bio: 'Me gustan los datos.',
    photoFileId: photo.id,
  }
  await testPrisma.candidateProfile.update({
    where: { id: application.profileId },
    data: {
      ...profile,
      phone: PHONE,
      experiences: {
        create: [
          { company: 'Antigua', position: 'Practicante', startDate: day(1), endDate: day(20) },
          { company: 'Nueva', position: 'Analista', startDate: day(25), description: 'Reportes' },
        ],
      },
      educations: {
        create: [
          { institution: 'Liceo', degree: 'Media', startDate: day(2), endDate: day(3) },
          { institution: 'UOH', degree: 'Ingeniería', field: 'Computación', startDate: day(4) },
        ],
      },
    },
  })
  // Al revés que las preguntas, para que el orden no salga de la inserción.
  await testPrisma.applicationAnswer.createMany({
    data: [
      { questionId: second.id, questionText: second.text, answer: false },
      { questionId: first.id, questionText: first.text, answer: true },
    ].map((answer) => ({ ...answer, applicationId: application.id })),
  })
  await testPrisma.application.update({
    where: { id: application.id },
    data: { coverLetter: 'Me interesa el equipo.' },
  })
  const view = {
    id: application.id,
    status: 'PENDING',
    submittedAt: application.submittedAt.toISOString(),
    decidedAt: null,
    coverLetter: 'Me interesa el equipo.',
    resumeFileId: application.resume.fileId,
    answers: [
      { questionId: first.id, questionText: first.text, answer: true },
      { questionId: second.id, questionText: second.text, answer: false },
    ],
    candidate: {
      id: application.profileId,
      ...profile,
      experiences: [
        {
          id: expect.any(String),
          company: 'Nueva',
          position: 'Analista',
          startDate: '2026-01-25',
          endDate: null,
          description: 'Reportes',
        },
        {
          id: expect.any(String),
          company: 'Antigua',
          position: 'Practicante',
          startDate: '2026-01-01',
          endDate: '2026-01-20',
          description: null,
        },
      ],
      educations: [
        {
          id: expect.any(String),
          institution: 'UOH',
          degree: 'Ingeniería',
          field: 'Computación',
          startDate: '2026-01-04',
          endDate: null,
        },
        {
          id: expect.any(String),
          institution: 'Liceo',
          degree: 'Media',
          field: null,
          startDate: '2026-01-02',
          endDate: '2026-01-03',
        },
      ],
    },
    jobOffer: { id: job.id, title: job.title },
  }
  return { headers, job, application, email, view }
}

describe('GET /employer/jobs/:id/applications', () => {
  it('trae la vista de empresa, sin correo ni teléfono', async () => {
    const { headers, job, email, view } = await fullApplication()
    const res = await listApplicants(headers, job.id)
    expect(res.status).toBe(200)
    expect(StrictSchema.array().parse(res.body.items)).toEqual([view])
    expect(res.body.nextCursor).toBeNull()
    expect(res.text).not.toContain(email)
    expect(res.text).not.toContain(PHONE)
  })

  it('va de quien postuló primero a quien postuló último, con el id para desempatar', async () => {
    const { headers, job } = await createOwnJob()
    const rows = [
      ['00000000-0000-4000-8000-0000000000a1', day(3)],
      ['00000000-0000-4000-8000-0000000000a4', day(2)],
      ['00000000-0000-4000-8000-0000000000a3', day(2)],
      ['00000000-0000-4000-8000-0000000000a2', day(1)],
    ] as const
    for (const [id, submittedAt] of rows) await applicant(job.id, { id, submittedAt })
    const { body } = await listApplicants(headers, job.id).expect(200)
    expect(ids(body.items)).toEqual([rows[3][0], rows[2][0], rows[1][0], rows[0][0]])
  })

  it('solo trae las de esa oferta', async () => {
    const { headers, job } = await createOwnJob()
    const other = await createJobOffer(job.employerId)
    const mine = await applicant(job.id)
    await applicant(other.id)
    const { body } = await listApplicants(headers, job.id).expect(200)
    expect(ids(body.items)).toEqual([mine.id])
  })

  it.each(ALL_STATUSES)('con ?status=%s trae solo esas', async (status) => {
    const { headers, job } = await createOwnJob()
    const applications = []
    for (const each of ALL_STATUSES) {
      applications.push(await applicant(job.id, { status: each }))
    }
    const all = await listApplicants(headers, job.id).expect(200)
    expect(all.body.items).toHaveLength(ALL_STATUSES.length)
    const { body } = await listApplicants(headers, job.id, { status }).expect(200)
    expect(ids(body.items)).toEqual(ids(applications.filter((row) => row.status === status)))
  })

  it('12 salen en dos páginas, aunque la última de la primera cambie de estado', async () => {
    const { headers, job } = await createOwnJob()
    const applications = []
    // De a dos con la misma fecha: el corte de página cae dentro de un empate.
    for (let index = 0; index < 12; index++) {
      const id = `00000000-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`
      const submittedAt = day(Math.floor((index + 1) / 2) + 1)
      applications.push(await applicant(job.id, { id, submittedAt }))
    }
    const query = { status: 'PENDING' }
    const first: Paginated<{ id: string }> = (
      await listApplicants(headers, job.id, query).expect(200)
    ).body
    expect(ids(first.items)).toEqual(ids(applications.slice(0, 10)))
    await testPrisma.application.update({
      where: { id: applications[9]!.id },
      data: { status: 'REJECTED' },
    })
    const { body } = await listApplicants(headers, job.id, {
      ...query,
      cursor: first.nextCursor,
    }).expect(200)
    expect(ids(body.items)).toEqual(ids(applications.slice(10)))
    expect(body.nextCursor).toBeNull()
  })

  it('con 10 justas no anuncia otra página', async () => {
    const { headers, job } = await createOwnJob()
    for (let index = 0; index < 10; index++) await applicant(job.id)
    const { body } = await listApplicants(headers, job.id).expect(200)
    expect(body.items).toHaveLength(10)
    expect(body.nextCursor).toBeNull()
  })

  it('una oferta propia sin postulaciones da una lista vacía', async () => {
    const { headers, job } = await createOwnJob()
    const { body } = await listApplicants(headers, job.id).expect(200)
    expect(body).toEqual({ items: [], nextCursor: null })
  })

  it('ajena, inexistente o con id mal formado da 404, tenga o no postulaciones', async () => {
    const empty = (await createOwnJob()).job
    const full = (await createOwnJob()).job
    await applicant(full.id)
    const { headers } = await loginAs('EMPLOYER')
    for (const id of [empty.id, full.id, randomUUID(), 'no-es-un-id']) {
      const res = await listApplicants(headers, id)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
    }
  })

  it('una oferta borrada da 404', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED', deletedAt: new Date() })
    await applicant(job.id)
    const res = await listApplicants(headers, job.id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  const cursorOf = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

  it.each([
    ['status', 'OTRO'],
    ['status', ''],
    ['cursor', ''],
    ['cursor', 'basura'],
    ['cursor', cursorOf(['2026-01-01T00:00:00.000Z', 'no-es-un-id'])],
    ['cursor', cursorOf(['0000-01-01T00:00:00.000Z', randomUUID()])],
  ])('un %s inválido (%j) da 400', async (field, value) => {
    const { headers, job } = await createOwnJob()
    const res = await listApplicants(headers, job.id, { [field]: value })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: field }],
    })
  })
})

describe('GET /employer/applications/:id', () => {
  it('trae la vista de empresa, sin correo ni teléfono', async () => {
    const { headers, application, email, view } = await fullApplication()
    const res = await getApplication(headers, application.id)
    expect(res.status).toBe(200)
    expect(StrictSchema.parse(res.body)).toEqual(view)
    expect(res.text).not.toContain(email)
    expect(res.text).not.toContain(PHONE)
  })

  it.each(ALL_STATUSES)('trae una en %s', async (status) => {
    const { headers, job } = await createOwnJob()
    const { id } = await applicant(job.id, { status })
    const decidedAt = day(20)
    await testPrisma.application.update({ where: { id }, data: { decidedAt } })
    const { body } = await getApplication(headers, id).expect(200)
    expect(body).toMatchObject({ id, status, decidedAt: decidedAt.toISOString() })
  })

  // D-008: un Match no se pierde por borrar la oferta.
  it('sigue viéndose si la oferta se borró', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED', deletedAt: new Date() })
    const { id } = await applicant(job.id, { status: 'MATCH' })
    const { body } = await getApplication(headers, id).expect(200)
    expect(body.id).toBe(id)
  })

  it('ajena, inexistente o con id mal formado da 404', async () => {
    const { job } = await createOwnJob()
    const { id } = await applicant(job.id)
    const { headers } = await loginAs('EMPLOYER')
    for (const each of [id, randomUUID(), 'no-es-un-id']) {
      const res = await getApplication(headers, each)
      expect(res.status).toBe(404)
      expect(res.body.error.code).toBe('NOT_FOUND')
    }
  })
})

describe.each([
  ['GET /employer/jobs/:id/applications', listApplicants],
  ['GET /employer/applications/:id', getApplication],
])('%s sin permiso', (_name, call) => {
  it('sin sesión da 401 y a un candidato, 403', async () => {
    const anonymous = await call({} as AuthHeaders, randomUUID())
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const candidate = await call((await loginAs('CANDIDATE')).headers, randomUUID())
    expect(candidate.status).toBe(403)
    expect(candidate.body.error.code).toBe('FORBIDDEN')
  })
})
