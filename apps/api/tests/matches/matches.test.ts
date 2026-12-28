import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { loginWithoutProfile } from '../candidates/helpers'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { raceWhile } from '../jobs/helpers'
import { app, COMPANY_CONTACT, confirm, MATCHES, scenario } from './helpers'

function storedMatches(applicationId: string) {
  return testPrisma.match.findMany({ where: { applicationId } })
}

function storedApplication(id: string) {
  return testPrisma.application.findUniqueOrThrow({ where: { id } })
}

describe('POST /matches', () => {
  it('crea el Match, deja la postulación en MATCH y da el contacto de la empresa', async () => {
    const { company, person, application, job } = await scenario()
    const res = await confirm(person.headers, { applicationId: application.id })
    expect(res.status).toBe(201)
    const rows = await storedMatches(application.id)
    expect(rows).toEqual([
      expect.objectContaining({
        applicationId: application.id,
        candidateId: person.profileId,
        employerId: company.profileId,
        jobOfferId: job.id,
      }),
    ])
    expect(res.body).toEqual({
      id: rows[0]!.id,
      createdAt: rows[0]!.createdAt.toISOString(),
      jobOffer: { id: job.id, title: job.title },
      counterpart: { name: 'Nube Canela', avatarFileId: company.logoFileId },
      counterpartContact: COMPANY_CONTACT,
    })
    expect((await storedApplication(application.id)).status).toBe('MATCH')
  })

  it.each(['PENDING', 'REJECTED', 'WITHDRAWN', 'MATCH'] as const)(
    'desde %s da 409 y no crea nada',
    async (status) => {
      const { person, application } = await scenario(status)
      const res = await confirm(person.headers, { applicationId: application.id })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('INVALID_TRANSITION')
      expect(await storedMatches(application.id)).toEqual([])
      expect(await storedApplication(application.id)).toEqual(application)
    },
  )

  it('un segundo intento da 409 y queda un solo Match', async () => {
    const { person, application } = await scenario()
    await confirm(person.headers, { applicationId: application.id }).expect(201)
    const res = await confirm(person.headers, { applicationId: application.id })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('INVALID_TRANSITION')
    expect(await storedMatches(application.id)).toHaveLength(1)
  })

  it('de dos envíos a la vez, uno responde 201 y el otro 409', async () => {
    const { person, application } = await scenario()
    const input = { applicationId: application.id }
    const results = await raceWhile(
      (tx) =>
        tx.$queryRaw`SELECT 1 FROM applications WHERE id = ${application.id}::uuid FOR UPDATE`,
      [confirm(person.headers, input), confirm(person.headers, input)],
    )
    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect(results.find((res) => res.status === 409)!.body.error.code).toBe('INVALID_TRANSITION')
    expect(await storedMatches(application.id)).toHaveLength(1)
  })

  it.each([
    ['pausada', { status: 'PAUSED' }],
    ['cerrada', { status: 'CLOSED' }],
    ['borrada', { status: 'CLOSED', deletedAt: new Date() }],
  ] as const)('se puede confirmar con la oferta %s', async (_case, data) => {
    const { person, application, job } = await scenario()
    await testPrisma.jobOffer.update({ where: { id: job.id }, data })
    await confirm(person.headers, { applicationId: application.id }).expect(201)
  })

  // Un 409 revelaría que existe.
  it.each(['ACCEPTED', 'PENDING'] as const)(
    'una postulación ajena en %s, inexistente o sin perfil da 404',
    async (status) => {
      const { application } = await scenario(status)
      const { headers } = await loginAs('CANDIDATE')
      const responses = [
        await confirm(headers, { applicationId: application.id }),
        await confirm((await loginWithoutProfile()).headers, { applicationId: application.id }),
        await confirm(headers, { applicationId: randomUUID() }),
      ]
      for (const res of responses) {
        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('NOT_FOUND')
      }
      expect(await storedMatches(application.id)).toEqual([])
      expect(await storedApplication(application.id)).toEqual(application)
    },
  )

  it.each([{}, { applicationId: 'no-es-un-id' }])('con %j da 400', async (body) => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await confirm(headers, body)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'applicationId' }],
    })
  })

  it('sin sesión da 401 y a una empresa, 403', async () => {
    const { company, application } = await scenario()
    const input = { applicationId: application.id }
    const anonymous = await request(app).post(MATCHES).send(input)
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await confirm(company.headers, input)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
    expect(await storedMatches(application.id)).toEqual([])
  })
})
