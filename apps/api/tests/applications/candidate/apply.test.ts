import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { loginWithoutProfile } from '../../candidates/helpers'
import { getFeed, type JobChanges } from '../../feed/helpers'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import { createApplication, createResume } from '../../helpers/factories'
import { raceWhile } from '../../jobs/helpers'
import {
  app,
  apply,
  APPLICATIONS,
  createQuestion,
  NOTHING,
  setup,
  stored,
  StrictApplicationSchema,
} from './helpers'

describe('POST /applications', () => {
  it('guarda la postulación completa y responde 201 solo con la vista del candidato', async () => {
    const { headers, profileId, resume, job, jobOfferId, required, optional, input } = await setup()
    const res = await apply(headers, input)
    expect(res.status).toBe(201)
    const { applications, answers, swipes } = await stored(jobOfferId)
    expect(applications).toHaveLength(1)
    expect(applications[0]).toMatchObject({
      candidateId: profileId,
      resumeId: resume.id,
      coverLetter: 'Me interesa el equipo.',
      status: 'PENDING',
      decidedAt: null,
    })
    expect(answers).toEqual([
      { questionId: required.id, questionText: required.text, answer: true },
      { questionId: optional.id, questionText: optional.text, answer: false },
    ])
    expect(swipes).toEqual([{ candidateId: profileId, direction: 'RIGHT' }])
    // El esquema es estricto: un campo de más hace fallar el parse.
    expect(StrictApplicationSchema.parse(res.body)).toMatchObject({
      id: applications[0]!.id,
      status: 'PENDING',
      submittedAt: applications[0]!.submittedAt.toISOString(),
      decidedAt: null,
      jobOffer: { id: jobOfferId, title: job.title },
    })
  })

  it.each([
    ['en null', null],
    ['vacía', '   '],
    ['ausente', undefined],
  ])('una carta %s queda en null', async (_case, coverLetter) => {
    const { headers, jobOfferId, input } = await setup()
    await apply(headers, { ...input, coverLetter }).expect(201)
    expect((await stored(jobOfferId)).applications[0]!.coverLetter).toBeNull()
  })

  it('una pregunta opcional puede quedar sin responder', async () => {
    const { headers, jobOfferId, required, input } = await setup()
    await apply(headers, { ...input, answers: input.answers.slice(0, 1) }).expect(201)
    const { answers } = await stored(jobOfferId)
    expect(answers.map(({ questionId }) => questionId)).toEqual([required.id])
  })

  it('responder "No" a una obligatoria no impide postular', async () => {
    const { headers, jobOfferId, required, input } = await setup()
    const answers = [{ questionId: required.id, answer: false }]
    await apply(headers, { ...input, answers }).expect(201)
    expect((await stored(jobOfferId)).answers).toMatchObject([{ answer: false }])
  })

  it('una oferta sin preguntas se postula sin respuestas', async () => {
    const { headers, jobOfferId, input } = await setup()
    await testPrisma.jobQuestion.deleteMany({ where: { jobOfferId } })
    await apply(headers, { ...input, answers: [] }).expect(201)
    expect(await stored(jobOfferId)).toMatchObject({ applications: [{}], answers: [] })
  })

  it('el texto copiado no cambia si después se edita la pregunta', async () => {
    const { headers, jobOfferId, required, input } = await setup()
    await apply(headers, input).expect(201)
    await testPrisma.jobQuestion.update({ where: { id: required.id }, data: { text: '¿Otra?' } })
    const { answers } = await stored(jobOfferId)
    expect(answers.find(({ questionId }) => questionId === required.id)!.questionText).toBe(
      required.text,
    )
  })

  it.each(['RIGHT', 'LEFT'] as const)('un swipe %s queda en RIGHT', async (direction) => {
    const { headers, profileId, jobOfferId, input } = await setup()
    await testPrisma.jobSwipe.create({ data: { candidateId: profileId, jobOfferId, direction } })
    await apply(headers, input).expect(201)
    expect((await stored(jobOfferId)).swipes).toEqual([
      { candidateId: profileId, direction: 'RIGHT' },
    ])
  })

  it('la oferta sale del feed', async () => {
    const { headers, jobOfferId, input } = await setup()
    const feedIds = async () => {
      const { items } = (await getFeed(headers).expect(200)).body
      return items.map(({ id }: { id: string }) => id)
    }
    expect(await feedIds()).toContain(jobOfferId)
    await apply(headers, input).expect(201)
    expect(await feedIds()).not.toContain(jobOfferId)
  })

  it('la oferta sale de Por completar', async () => {
    const { headers, profileId, jobOfferId, input } = await setup()
    await testPrisma.jobSwipe.create({
      data: { candidateId: profileId, jobOfferId, direction: 'RIGHT' },
    })
    const pending = () => request(app).get('/api/v1/feed/pending').set(headers).expect(200)
    expect((await pending()).body).toHaveLength(1)
    await apply(headers, input).expect(201)
    expect((await pending()).body).toEqual([])
  })

  it.each(['PENDING', 'WITHDRAWN'] as const)(
    'con una postulación %s da 409 aunque la oferta esté pausada',
    async (status) => {
      const { headers, profileId, resume, jobOfferId, input } = await setup({
        job: { status: 'PAUSED' },
      })
      await createApplication({ candidateId: profileId, jobOfferId, resumeId: resume.id, status })
      const before = await stored(jobOfferId)
      const res = await apply(headers, input)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('APPLICATION_DUPLICATE')
      expect(await stored(jobOfferId)).toEqual(before)
    },
  )

  it('dos personas pueden postular a la misma oferta', async () => {
    const first = await setup()
    const second = await setup()
    await apply(first.headers, first.input).expect(201)
    await apply(second.headers, first.input).expect(201)
    const { applications } = await stored(first.jobOfferId)
    expect(applications.map(({ candidateId }) => candidateId).sort()).toEqual(
      [first.profileId, second.profileId].sort(),
    )
  })

  it('acepta las respuestas de 10 preguntas, el máximo de una oferta (D-011), y no 11', async () => {
    const { headers, input, jobOfferId } = await setup()
    await testPrisma.jobQuestion.deleteMany({ where: { jobOfferId } })
    const questions = await Promise.all(
      Array.from({ length: 10 }, (_, index) => createQuestion(jobOfferId, index + 1)),
    )
    const answers = questions.map(({ id }) => ({ questionId: id, answer: true }))
    const tooMany = [...answers, { questionId: randomUUID(), answer: true }]
    const res = await apply(headers, { ...input, answers: tooMany }).expect(400)
    expect(res.body.error.details).toMatchObject([{ path: 'answers' }])
    await apply(headers, { ...input, answers }).expect(201)
  })

  it('de dos envíos a la vez queda uno y el otro recibe 409', async () => {
    const { headers, jobOfferId, input } = await setup()
    // El bloqueo de la tabla deja leer: las dos peticiones llegan a insertar antes de seguir.
    const results = await raceWhile(
      (tx) => tx.$executeRaw`LOCK TABLE applications IN SHARE MODE`,
      [apply(headers, input), apply(headers, input)],
    )
    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('APPLICATION_DUPLICATE')
    const { applications, answers, swipes } = await stored(jobOfferId)
    expect([applications.length, answers.length, swipes.length]).toEqual([1, 2, 1])
  })

  it('un swipe que se guarda a la vez no la hace fallar', async () => {
    const { headers, profileId, jobOfferId, input } = await setup()
    const [res] = await raceWhile(
      (tx) =>
        tx.jobSwipe.create({ data: { candidateId: profileId, jobOfferId, direction: 'LEFT' } }),
      [apply(headers, input)],
    )
    expect(res!.status).toBe(201)
    expect((await stored(jobOfferId)).swipes).toEqual([
      { candidateId: profileId, direction: 'RIGHT' },
    ])
  })

  it.each<[string, JobChanges, number, string]>([
    ['pausada', { status: 'PAUSED' }, 409, 'JOB_NOT_OPEN'],
    ['cerrada', { status: 'CLOSED' }, 409, 'JOB_NOT_OPEN'],
    ['en borrador', { status: 'DRAFT', publishedAt: null }, 404, 'NOT_FOUND'],
    ['cerrada sin publicarse', { status: 'CLOSED', publishedAt: null }, 404, 'NOT_FOUND'],
    ['borrada', { status: 'CLOSED', deletedAt: new Date() }, 404, 'NOT_FOUND'],
  ])('una oferta %s no recibe postulaciones', async (_case, job, status, code) => {
    const { headers, jobOfferId, input } = await setup({ job })
    const res = await apply(headers, input)
    expect(res.status).toBe(status)
    expect(res.body.error.code).toBe(code)
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  // Quien reintenta tras perder la respuesta creería que nunca llegó.
  it('si ya postuló y la empresa borró la oferta, lo dice solo a esa persona', async () => {
    const { headers, jobOfferId, input } = await setup()
    expect((await apply(headers, input)).status).toBe(201)
    await testPrisma.jobOffer.update({
      where: { id: jobOfferId },
      data: { status: 'CLOSED', deletedAt: new Date() },
    })
    const res = await apply(headers, input)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('APPLICATION_DUPLICATE')

    const other = await setup()
    const hidden = await apply(other.headers, input)
    expect(hidden.status).toBe(404)
    expect(hidden.body.error.code).toBe('NOT_FOUND')
    expect((await stored(jobOfferId)).applications).toHaveLength(1)
  })

  it('una oferta que no existe da 404', async () => {
    const { headers, input } = await setup()
    const res = await apply(headers, { ...input, jobOfferId: randomUUID() })
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it.each<[string, JobChanges, number, string]>([
    ['la pausa', { status: 'PAUSED' }, 409, 'JOB_NOT_OPEN'],
    ['la borra', { status: 'CLOSED', deletedAt: new Date() }, 404, 'NOT_FOUND'],
  ])(
    'si la empresa %s en ese momento, espera y no guarda nada',
    async (_case, data, status, code) => {
      const { headers, jobOfferId, input } = await setup()
      const [res] = await raceWhile(
        (tx) => tx.jobOffer.update({ where: { id: jobOfferId }, data }),
        [apply(headers, input)],
      )
      expect(res!.status).toBe(status)
      expect(res!.body.error.code).toBe(code)
      expect(await stored(jobOfferId)).toEqual(NOTHING)
    },
  )

  it('si la empresa cambia las preguntas en ese momento, valida contra las nuevas', async () => {
    const { headers, jobOfferId, input } = await setup()
    const [res] = await raceWhile(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM job_offers WHERE id = ${jobOfferId}::uuid FOR UPDATE`
        await tx.jobQuestion.deleteMany({ where: { jobOfferId } })
        await tx.jobQuestion.create({ data: { jobOfferId, position: 1, text: '¿Nueva?' } })
      },
      [apply(headers, input)],
    )
    expect(res!.status).toBe(400)
    expect(res!.body.error.code).toBe('VALIDATION_ERROR')
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it.each([
    ['nombre', { firstName: ' ' }],
    ['apellido', { lastName: '' }],
    ['teléfono', { phone: null }],
    ['ciudad', { city: null }],
    ['país', { country: null }],
    ['profesión', { profession: null }],
  ])('un perfil sin %s da 422', async (_case, profile) => {
    const { headers, jobOfferId, input } = await setup({ profile })
    const res = await apply(headers, input)
    expect(res.status).toBe(422)
    expect(res.body.error.code).toBe('PROFILE_INCOMPLETE')
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('una cuenta sin perfil da 422', async () => {
    const { jobOfferId, input } = await setup()
    const { headers } = await loginWithoutProfile()
    const res = await apply(headers, input)
    expect(res.status).toBe(422)
    expect(res.body.error.code).toBe('PROFILE_INCOMPLETE')
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('con un CV que no es el vigente da 422', async () => {
    const { headers, resume, jobOfferId, input } = await setup()
    await testPrisma.resume.update({ where: { id: resume.id }, data: { isCurrent: false } })
    const res = await apply(headers, input)
    expect(res.status).toBe(422)
    expect(res.body.error.code).toBe('RESUME_REQUIRED')
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('de varios CV usa el vigente', async () => {
    const { headers, profileId, resume, jobOfferId, input } = await setup()
    await createResume(profileId, { isCurrent: false })
    await apply(headers, input).expect(201)
    expect((await stored(jobOfferId)).applications[0]!.resumeId).toBe(resume.id)
  })

  it('una obligatoria sin responder da 400 y dice cuál', async () => {
    const { headers, jobOfferId, required, input } = await setup()
    const res = await apply(headers, { ...input, answers: input.answers.slice(1) })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'answers', message: `Falta responder: ${required.text}` }],
    })
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('una pregunta de otra oferta da 400 y dice cuál', async () => {
    const { headers, jobOfferId, input } = await setup()
    const other = await setup()
    const foreign = await createQuestion(other.jobOfferId, 3)
    const answers = [...input.answers, { questionId: foreign.id, answer: true }]
    const res = await apply(headers, { ...input, answers })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'answers.2.questionId', message: 'Esta pregunta no es de la oferta.' }],
    })
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('una carta de más de 2000 caracteres da 400', async () => {
    const { headers, jobOfferId, input } = await setup()
    const res = await apply(headers, { ...input, coverLetter: 'a'.repeat(2001) })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'coverLetter' }],
    })
    expect(await stored(jobOfferId)).toEqual(NOTHING)
    await apply(headers, { ...input, coverLetter: 'a'.repeat(2000) }).expect(201)
  })

  it('si falla lo último que guarda, no queda nada a medias', async () => {
    const { headers, jobOfferId, input } = await setup()
    await testPrisma.$executeRaw`
      ALTER TABLE job_swipes ADD CONSTRAINT test_no_swipes CHECK (false) NOT VALID`
    try {
      const res = await apply(headers, input)
      expect(res.status).toBe(500)
      expect(res.body.error.code).toBe('INTERNAL')
    } finally {
      await testPrisma.$executeRaw`ALTER TABLE job_swipes DROP CONSTRAINT test_no_swipes`
    }
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })

  it('sin sesión da 401 y a una empresa, 403', async () => {
    const { jobOfferId, input } = await setup()
    const anonymous = await request(app).post(APPLICATIONS).send(input)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await apply((await loginAs('EMPLOYER')).headers, input)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
    expect(await stored(jobOfferId)).toEqual(NOTHING)
  })
})
