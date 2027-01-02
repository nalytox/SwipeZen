import { randomUUID } from 'node:crypto'
import { ERROR_MESSAGES, JOB_STATUSES } from '@swipzen/shared/common'
import { JobOfferForEmployerSchema } from '@swipzen/shared/employer'
import request, { type Test } from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createOwnJob, PUBLISHED_AT, storedJob } from './helpers'

const app = testApp()
const JOBS = '/api/v1/employer/jobs'

const required = {
  title: 'Analista de datos',
  location: 'Rancagua',
  comunaCode: '06101',
  modality: 'HYBRID' as const,
  contractType: 'Indefinido',
  workSchedule: 'Completa',
  experienceLevel: '1 a 3 años',
  category: 'Tecnología y datos',
  summary: 'Vas a ordenar los datos de ventas.',
  sectionExperience: 'Un año con SQL.',
  sectionProfile: 'Explicas lo técnico en simple.',
  sectionResponsibilities: 'Preparar los reportes de cada semana.',
}

const full = {
  ...required,
  companyName: 'Viña Dos Soles',
  educationLevel: 'Técnicos',
  language: 'Inglés',
  isInclusive: true,
  salaryMin: 900_000,
  salaryMax: 1_200_000,
  salaryCurrency: 'CLP',
  sectionBenefits: 'Colación y transporte.',
}

const withoutOptionals = {
  ...required,
  // El nombre que la fábrica le pone al perfil.
  companyName: 'Acme',
  educationLevel: null,
  language: null,
  isInclusive: false,
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  sectionBenefits: null,
}

const noQuestions = { questions: [], areQuestionsLocked: false }

const invalid: [string, string, object][] = [
  ['una oferta sin título', 'title', { title: undefined }],
  ['una oferta sin Experiencia', 'sectionExperience', { sectionExperience: undefined }],
  ['una oferta sin Perfil', 'sectionProfile', { sectionProfile: undefined }],
  ['una oferta sin Funciones', 'sectionResponsibilities', { sectionResponsibilities: undefined }],
  ['una modalidad que no existe', 'modality', { modality: 'MARS' }],
  ['una oferta híbrida sin comuna', 'comunaCode', { comunaCode: undefined }],
  ['una oferta presencial sin comuna', 'comunaCode', { modality: 'ONSITE', comunaCode: undefined }],
  ['una comuna que no existe', 'comunaCode', { comunaCode: '99999' }],
  ['el nombre de una comuna', 'comunaCode', { comunaCode: 'Rancagua' }],
  ['un código de comuna sin el cero', 'comunaCode', { comunaCode: '6101' }],
  ['un contrato fuera de la lista', 'contractType', { contractType: 'Plazo fijo, 6 meses' }],
  ['una oferta sin jornada', 'workSchedule', { workSchedule: undefined }],
  ['una oferta sin la experiencia que pide', 'experienceLevel', { experienceLevel: undefined }],
  ['unos estudios fuera de la lista', 'educationLevel', { educationLevel: 'Magíster' }],
  ['un idioma fuera de la lista', 'language', { language: 'Klingon' }],
  ['una categoría fuera de la lista', 'category', { category: 'Tecnología' }],
  ['un sueldo mínimo mayor que el máximo', 'salaryMax', { salaryMin: 1_300_000 }],
  ['un sueldo sin moneda', 'salaryCurrency', { salaryCurrency: undefined }],
  ['un sueldo con decimales', 'salaryMin', { salaryMin: 900_000.5 }],
  ['un sueldo de 3.000.000.000', 'salaryMax', { salaryMax: 3_000_000_000 }],
]

// La base aceptaría todos estos valores: si uno pasa, se nota en la fila.
function fieldsNobodyCanSend(employerId: string) {
  return {
    id: randomUUID(),
    employerId,
    status: 'ACTIVE',
    publishedAt: PUBLISHED_AT,
    deletedAt: PUBLISHED_AT,
    imageFileId: null,
  }
}

function create(body: object) {
  return request(app).post(JOBS).send(body)
}

function get(id: string) {
  return request(app).get(`${JOBS}/${id}`)
}

function update(id: string, body: object) {
  return request(app).put(`${JOBS}/${id}`).send(body)
}

type Endpoint = [string, (id: string) => Test]

const endpointsWithId: Endpoint[] = [
  ['GET /employer/jobs/:id', get],
  ['PUT /employer/jobs/:id', (id) => update(id, full)],
  [
    'PATCH /employer/jobs/:id/status',
    (id) => request(app).patch(`${JOBS}/${id}/status`).send({ status: 'PAUSED' }),
  ],
  ['DELETE /employer/jobs/:id', (id) => request(app).delete(`${JOBS}/${id}`)],
]

describe.each<Endpoint>([['POST /employer/jobs', () => create(full)], ...endpointsWithId])(
  '%s',
  (_endpoint, call) => {
    it('sin sesión da 401', async () => {
      const { job } = await createOwnJob()
      const res = await call(job.id)
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('UNAUTHENTICATED')
    })

    it('un candidato recibe 403', async () => {
      const { job } = await createOwnJob()
      const { headers } = await loginAs('CANDIDATE')
      const res = await call(job.id).set(headers)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    })
  },
)

describe.each(endpointsWithId)('%s', (_endpoint, call) => {
  // El mismo cuerpo en todos los casos: otro mensaje delataría que la oferta existe.
  const notFound = { error: { code: 'NOT_FOUND', message: ERROR_MESSAGES.NOT_FOUND } }

  it('la oferta de otra empresa da 404', async () => {
    const { job } = await createOwnJob()
    const { headers } = await loginAs('EMPLOYER')
    const res = await call(job.id).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
    expect(await storedJob(job.id)).toEqual(job)
  })

  it('da 404 con una oferta borrada', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED', deletedAt: new Date() })
    const res = await call(job.id).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
    expect(await storedJob(job.id)).toEqual(job)
  })

  it.each([
    ['una oferta que no existe', randomUUID()],
    ['un id mal formado', '123'],
  ])('da 404 con %s', async (_case, id) => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await call(id).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
  })
})

describe('POST /employer/jobs', () => {
  it('crea la oferta como borrador', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    const res = await create(full).set(headers)
    expect(res.status).toBe(201)
    expect(JobOfferForEmployerSchema.safeParse(res.body).success).toBe(true)
    const draft = { ...full, imageFileId: null, status: 'DRAFT', publishedAt: null }
    expect(res.body).toEqual({ ...draft, ...noQuestions, id: expect.any(String) })
    expect(await storedJob(res.body.id)).toMatchObject({
      ...draft,
      employerId: profileId,
      deletedAt: null,
    })
  })

  it('sin nombre de empresa usa el del perfil', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await create(required).set(headers)
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject(withoutOptionals)
  })

  it('una oferta remota va sin comuna (D-028)', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await create({ ...required, modality: 'REMOTE', comunaCode: undefined }).set(
      headers,
    )
    expect(res.status).toBe(201)
    expect(res.body.comunaCode).toBeNull()
  })

  it('acepta otro nombre de empresa', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await create({ ...required, companyName: 'Viña Dos Soles' }).set(headers)
    expect(res.status).toBe(201)
    expect(res.body.companyName).toBe('Viña Dos Soles')
  })

  it('sin perfil de empresa da 404 y dice qué falta', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    await testPrisma.employerProfile.delete({ where: { id: profileId } })
    const res = await create(full).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Completa el perfil de tu empresa antes de crear una oferta.',
      },
    })
  })

  it('ignora estado, dueño y fechas que vengan en el body', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    const other = await loginAs('EMPLOYER')
    const extra = fieldsNobodyCanSend(other.profileId)
    const res = await create({ ...full, ...extra }).set(headers)
    expect(res.status).toBe(201)
    expect(res.body.id).not.toBe(extra.id)
    expect(await storedJob(res.body.id)).toMatchObject({
      employerId: profileId,
      status: 'DRAFT',
      publishedAt: null,
      deletedAt: null,
    })
  })

  it.each(invalid)('da 400 con %s', async (_case, path, changes) => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    const res = await create({ ...full, ...changes }).set(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
    expect(await testPrisma.jobOffer.count({ where: { employerId: profileId } })).toBe(0)
  })
})

describe('GET /employer/jobs/:id', () => {
  it('devuelve la oferta completa, sin datos internos', async () => {
    const { headers, job } = await createOwnJob({ ...full, status: 'PAUSED' })
    const res = await get(job.id).set(headers)
    expect(res.status).toBe(200)
    expect(JobOfferForEmployerSchema.safeParse(res.body).success).toBe(true)
    expect(res.body).toEqual({
      ...full,
      ...noQuestions,
      id: job.id,
      imageFileId: null,
      status: 'PAUSED',
      publishedAt: '2026-01-15T12:00:00.000Z',
    })
  })

  it('lee una oferta anterior a D-028, con contrato libre y sin los campos nuevos', async () => {
    const contractType = 'Plazo fijo, 6 meses'
    const { headers, job } = await createOwnJob({ contractType })
    const res = await get(job.id).set(headers)
    expect(res.status).toBe(200)
    expect(JobOfferForEmployerSchema.parse(res.body)).toMatchObject({
      contractType,
      comunaCode: null,
      workSchedule: null,
      experienceLevel: null,
      educationLevel: null,
      language: null,
      isInclusive: false,
    })
  })
})

describe('PUT /employer/jobs/:id', () => {
  it('reemplaza el contenido y deja en null lo que no llega', async () => {
    const { headers, job } = await createOwnJob(full)
    const content = { ...withoutOptionals, title: 'Analista de ventas' }
    const res = await update(job.id, { ...required, title: 'Analista de ventas' }).set(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      ...content,
      ...noQuestions,
      id: job.id,
      imageFileId: null,
      status: 'ACTIVE',
      publishedAt: '2026-01-15T12:00:00.000Z',
    })
    expect(await storedJob(job.id)).toEqual({ ...job, ...content, updatedAt: expect.any(Date) })
  })

  it.each(JOB_STATUSES)('una oferta %s se puede editar y no cambia de estado', async (status) => {
    const { headers, job } = await createOwnJob({ status })
    const res = await update(job.id, full).set(headers)
    expect(res.status).toBe(200)
    expect(await storedJob(job.id)).toEqual({ ...job, ...full, updatedAt: expect.any(Date) })
  })

  it('ignora estado, dueño, fechas e imagen que vengan en el body', async () => {
    const { userId, headers, job } = await createOwnJob({ status: 'DRAFT', publishedAt: null })
    const image = await testPrisma.file.create({
      data: {
        ownerUserId: userId,
        kind: 'JOB_IMAGE',
        storageKey: randomUUID(),
        mime: 'image/png',
        size: 64,
        originalName: 'oferta.png',
      },
    })
    const draft = await testPrisma.jobOffer.update({
      where: { id: job.id },
      data: { imageFileId: image.id },
    })
    const other = await loginAs('EMPLOYER')
    const res = await update(job.id, { ...full, ...fieldsNobodyCanSend(other.profileId) }).set(
      headers,
    )
    expect(res.status).toBe(200)
    expect(await storedJob(job.id)).toEqual({ ...draft, ...full, updatedAt: expect.any(Date) })
  })

  it('desde una cuenta sin perfil da el mismo 404 que una oferta que no existe', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    await testPrisma.employerProfile.delete({ where: { id: profileId } })
    const res = await update(randomUUID(), required).set(headers)
    expect(res.status).toBe(404)
    expect(res.body.error.message).toBe('No encontramos lo que buscas.')
  })

  it.each(invalid)('da 400 con %s y la oferta no cambia', async (_case, path, changes) => {
    const { headers, job } = await createOwnJob()
    const res = await update(job.id, { ...full, ...changes }).set(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
    expect(await storedJob(job.id)).toEqual(job)
  })
})

describe('límite de ofertas nuevas', () => {
  it('la número 31 de una cuenta en 15 minutos da 429, sin afectar a otra cuenta', async () => {
    const { headers, profileId } = await loginAs('EMPLOYER')
    // Un formulario que no pasa la validación no gasta cupo.
    await create({}).set(headers).expect(400)
    for (let count = 0; count < 30; count++) await create(required).set(headers).expect(201)

    const res = await create(required).set(headers)

    expect(res.status).toBe(429)
    expect(res.body.error.code).toBe('RATE_LIMITED')
    expect(await testPrisma.jobOffer.count({ where: { employerId: profileId } })).toBe(30)
    await create(required)
      .set((await loginAs('EMPLOYER')).headers)
      .expect(201)
  })
})
