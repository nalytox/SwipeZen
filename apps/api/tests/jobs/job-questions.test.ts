import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { testPrisma } from '../helpers/db'
import { createApplication, createCandidate, createResume } from '../helpers/factories'
import { createOwnJob } from './helpers'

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
