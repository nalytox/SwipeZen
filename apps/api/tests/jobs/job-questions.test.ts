import { randomUUID } from 'node:crypto'
import { ERROR_MESSAGES } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createApplication, createCandidate, createResume } from '../helpers/factories'
import { createOwnJob, raceWhile } from './helpers'

const app = testApp()
const JOBS = '/api/v1/employer/jobs'

type Auth = { Authorization: string }

async function createApplicant() {
  const candidate = await createCandidate()
  const resume = await createResume(candidate.id, { isCurrent: true })
  return { candidateId: candidate.id, resumeId: resume.id }
}

// La oferta trae dos preguntas, guardadas en desorden: así se nota quién ordena.
async function createJobWithQuestions() {
  const { headers, job } = await createOwnJob()
  for (const [position, text, isRequired] of [
    [2, '¿Puedes partir este mes?', false],
    [1, '¿Tienes licencia de conducir?', true],
  ] as const) {
    await testPrisma.jobQuestion.create({
      data: { jobOfferId: job.id, position, text, isRequired },
    })
  }
  return { headers, job }
}

const SAVED = [
  { id: expect.any(String), text: '¿Tienes licencia de conducir?', position: 1, isRequired: true },
  { id: expect.any(String), text: '¿Puedes partir este mes?', position: 2, isRequired: false },
]

// Todo lo que responde una oferta completa sobre una que ya existe.
const responses = {
  leer: (id: string, headers: Auth) => request(app).get(`${JOBS}/${id}`).set(headers),
  editar: async (id: string, headers: Auth) => {
    const { body } = await request(app).get(`${JOBS}/${id}`).set(headers).expect(200)
    // La fábrica deja la oferta sin lo que el formulario exige.
    const input = {
      ...body,
      modality: 'REMOTE',
      workSchedule: 'Completa',
      experienceLevel: 'Sin experiencia',
    }
    return request(app).put(`${JOBS}/${id}`).set(headers).send(input)
  },
  'cambiar de estado': (id: string, headers: Auth) =>
    request(app).patch(`${JOBS}/${id}/status`).set(headers).send({ status: 'PAUSED' }),
}

describe('las preguntas en las respuestas de una oferta', () => {
  it.each(Object.entries(responses))(
    'al %s vienen en orden, sin bloqueo si no hay postulaciones',
    async (_case, call) => {
      const { headers, job } = await createJobWithQuestions()
      const res = await call(job.id, headers)
      expect(res.status).toBe(200)
      expect(res.body.questions).toEqual(SAVED)
      expect(res.body.areQuestionsLocked).toBe(false)
    },
  )

  it.each(Object.entries(responses))(
    'al %s quedan bloqueadas con una postulación',
    async (_case, call) => {
      const { headers, job } = await createJobWithQuestions()
      await createApplication({
        ...(await createApplicant()),
        jobOfferId: job.id,
        status: 'WITHDRAWN',
      })
      const res = await call(job.id, headers)
      expect(res.status).toBe(200)
      expect(res.body.questions).toEqual(SAVED)
      expect(res.body.areQuestionsLocked).toBe(true)
    },
  )

  it('una oferta recién creada no trae preguntas ni bloqueo', async () => {
    const { headers, job } = await createOwnJob()
    const { body } = await request(app).get(`${JOBS}/${job.id}`).set(headers).expect(200)
    const res = await request(app)
      .post(JOBS)
      .set(headers)
      .send({
        ...body,
        modality: 'REMOTE',
        workSchedule: 'Completa',
        experienceLevel: 'Sin experiencia',
      })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ questions: [], areQuestionsLocked: false })
  })
})

function replace(id: string, questions: object[]) {
  return request(app).put(`${JOBS}/${id}/questions`).send({ questions })
}

function storedQuestions(jobOfferId: string) {
  return testPrisma.jobQuestion.findMany({
    where: { jobOfferId },
    orderBy: { position: 'asc' },
    select: { id: true, text: true, position: true, isRequired: true },
  })
}

const NEW = [{ text: '¿Nueva?' }]

describe('PUT /employer/jobs/:id/questions', () => {
  it('reemplaza la lista en el orden recibido', async () => {
    const { headers, job } = await createJobWithQuestions()
    const res = await replace(job.id, [
      { text: '  ¿Puedes viajar?  ', isRequired: false },
      { text: '¿Sabes SQL?' },
      { text: '¿Vives cerca?', isRequired: true },
    ]).set(headers)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ id: job.id, areQuestionsLocked: false })
    expect(res.body.questions).toEqual([
      { id: expect.any(String), text: '¿Puedes viajar?', position: 1, isRequired: false },
      { id: expect.any(String), text: '¿Sabes SQL?', position: 2, isRequired: true },
      { id: expect.any(String), text: '¿Vives cerca?', position: 3, isRequired: true },
    ])
    expect(await storedQuestions(job.id)).toEqual(res.body.questions)
    const read = await request(app).get(`${JOBS}/${job.id}`).set(headers).expect(200)
    expect(read.body).toEqual(res.body)
  })

  it('una lista vacía las borra', async () => {
    const { headers, job } = await createJobWithQuestions()
    const res = await replace(job.id, []).set(headers)
    expect(res.status).toBe(200)
    expect(res.body.questions).toEqual([])
    expect(await storedQuestions(job.id)).toEqual([])
  })

  it('acepta 10 preguntas de 200 caracteres', async () => {
    const { headers, job } = await createOwnJob()
    const res = await replace(job.id, Array(10).fill({ text: 'a'.repeat(200) })).set(headers)
    expect(res.status).toBe(200)
    expect(await storedQuestions(job.id)).toHaveLength(10)
  })

  it.each(['PENDING', 'WITHDRAWN'] as const)(
    'con una postulación %s da 409 y no cambian',
    async (status) => {
      const { headers, job } = await createJobWithQuestions()
      await createApplication({ ...(await createApplicant()), jobOfferId: job.id, status })
      const before = await storedQuestions(job.id)
      const res = await replace(job.id, NEW).set(headers)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('QUESTIONS_LOCKED')
      expect(await storedQuestions(job.id)).toEqual(before)
    },
  )

  it.each<[string, string, object[]]>([
    ['11 preguntas', 'questions', Array(11).fill({ text: '¿Sí?' })],
    ['un texto vacío', 'questions.1.text', [{ text: '¿Sí?' }, { text: '   ' }]],
    ['un texto de 201 caracteres', 'questions.0.text', [{ text: 'a'.repeat(201) }]],
    ['el carácter nulo', 'questions.0.text', [{ text: '¿Sí\u0000?' }]],
  ])('da 400 con %s', async (_case, path, questions) => {
    const { headers, job } = await createJobWithQuestions()
    const before = await storedQuestions(job.id)
    const res = await replace(job.id, questions).set(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
    expect(await storedQuestions(job.id)).toEqual(before)
  })

  it('sin sesión da 401 y a un candidato, 403', async () => {
    const { job } = await createJobWithQuestions()
    const before = await storedQuestions(job.id)
    const anonymous = await replace(job.id, NEW)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const candidate = await replace(job.id, NEW).set((await loginAs('CANDIDATE')).headers)
    expect(candidate.status).toBe(403)
    expect(candidate.body.error.code).toBe('FORBIDDEN')
    expect(await storedQuestions(job.id)).toEqual(before)
  })

  // El mismo cuerpo en todos los casos: otro mensaje delataría que la oferta existe.
  const notFound = { error: { code: 'NOT_FOUND', message: ERROR_MESSAGES.NOT_FOUND } }

  it('la oferta de otra empresa da 404 y no cambia', async () => {
    const { job } = await createJobWithQuestions()
    const before = await storedQuestions(job.id)
    const res = await replace(job.id, NEW).set((await loginAs('EMPLOYER')).headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
    expect(await storedQuestions(job.id)).toEqual(before)
  })

  it('da 404 con una oferta borrada', async () => {
    const { headers, job } = await createOwnJob({ status: 'CLOSED', deletedAt: new Date() })
    const res = await replace(job.id, NEW).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
    expect(await storedQuestions(job.id)).toEqual([])
  })

  it.each([
    ['una oferta que no existe', randomUUID()],
    ['un id mal formado', '123'],
  ])('da 404 con %s', async (_case, id) => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await replace(id, NEW).set(headers)
    expect(res.status).toBe(404)
    expect(res.body).toEqual(notFound)
  })

  it('si alguien postula en ese momento, espera y da 409', async () => {
    const { headers, job } = await createJobWithQuestions()
    const applicant = await createApplicant()
    const before = await storedQuestions(job.id)
    const [res] = await raceWhile(
      // Lo mismo que hace POST /applications: toma la oferta y guarda.
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM job_offers WHERE id = ${job.id}::uuid FOR SHARE`
        await tx.application.create({ data: { ...applicant, jobOfferId: job.id } })
      },
      [replace(job.id, NEW).set(headers)],
    )
    expect(res!.status).toBe(409)
    expect(res!.body.error.code).toBe('QUESTIONS_LOCKED')
    expect(await storedQuestions(job.id)).toEqual(before)
  })

  it('de dos reemplazos a la vez queda una de las dos listas completa', async () => {
    const { headers, job } = await createJobWithQuestions()
    const lists = [
      ['Uno', 'Dos', 'Tres'],
      ['Cuatro', 'Cinco'],
    ]
    const results = await raceWhile(
      (tx) => tx.$queryRaw`SELECT 1 FROM job_offers WHERE id = ${job.id}::uuid FOR UPDATE`,
      lists.map((texts) =>
        replace(
          job.id,
          texts.map((text) => ({ text })),
        ).set(headers),
      ),
    )
    expect(results.map((res) => res.status)).toEqual([200, 200])
    const stored = (await storedQuestions(job.id)).map(({ text }) => text)
    expect(lists).toContainEqual(stored)
  })
})
