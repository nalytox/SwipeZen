import { randomUUID } from 'node:crypto'
import type { MatchDetail } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { applyTransition } from '../../src/modules/applications/application-status'
import { loginWithoutProfile } from '../candidates/helpers'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createJobOffer } from '../helpers/factories'
import { raceWhile } from '../jobs/helpers'
import {
  app,
  CANDIDATE_PHONE,
  COMPANY_CONTACT,
  confirm,
  createCompany,
  createMatch,
  createPerson,
  getMatch,
  listMatches,
  MATCHES,
  scenario,
} from './helpers'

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
      applicationId: application.id,
      jobOffer: { id: job.id, title: job.title },
      // El nombre que vio al postular, que puede no ser el del perfil.
      counterpart: { name: job.companyName, avatarFileId: company.logoFileId },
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

  it('si la persona se retira en ese momento, da 409 y no crea nada', async () => {
    const { person, application } = await scenario()
    const [res] = await raceWhile(
      (tx) => applyTransition(tx, application.id, 'WITHDRAW'),
      [confirm(person.headers, { applicationId: application.id })],
    )
    expect(res!.status).toBe(409)
    expect(res!.body.error.code).toBe('INVALID_TRANSITION')
    expect(await storedMatches(application.id)).toEqual([])
    expect((await storedApplication(application.id)).status).toBe('WITHDRAWN')
  })

  it('si el Match no se puede crear, la postulación sigue en ACCEPTED', async () => {
    const { person, application } = await scenario()
    await testPrisma.$executeRaw`
      ALTER TABLE matches ADD CONSTRAINT test_no_matches CHECK (false) NOT VALID`
    try {
      const res = await confirm(person.headers, { applicationId: application.id })
      expect(res.status).toBe(500)
      expect(res.body.error.code).toBe('INTERNAL')
    } finally {
      await testPrisma.$executeRaw`ALTER TABLE matches DROP CONSTRAINT test_no_matches`
    }
    expect(await storedMatches(application.id)).toEqual([])
    expect(await storedApplication(application.id)).toEqual(application)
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

// Un Match entre las dos partes, y otro de terceros que ninguna debe ver.
async function matched() {
  const [company, person, other, stranger] = await Promise.all([
    createCompany(),
    createPerson(),
    createCompany(),
    createPerson(),
  ])
  const { match, job } = await createMatch(person, company)
  await createMatch(stranger, other)
  const base = {
    id: match.id,
    createdAt: match.createdAt.toISOString(),
    applicationId: match.applicationId,
    jobOffer: { id: job.id, title: job.title },
  }
  const forPerson = {
    ...base,
    counterpart: { name: job.companyName, avatarFileId: company.logoFileId },
    counterpartContact: COMPANY_CONTACT,
  }
  const forCompany = {
    ...base,
    counterpart: { name: 'Rosa Fuentes', avatarFileId: person.photoFileId },
    counterpartContact: { email: person.accountEmail, phone: CANDIDATE_PHONE },
  }
  return { company, person, match, forPerson, forCompany }
}

const matchId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('GET /matches', () => {
  it('cada parte ve solo los suyos, con el contacto de la otra y nada más', async () => {
    const { company, person, forPerson, forCompany } = await matched()
    const asPerson = await listMatches(person.headers)
    expect(asPerson.status).toBe(200)
    expect(asPerson.body).toEqual({ items: [forPerson], nextCursor: null })
    const asCompany = await listMatches(company.headers)
    expect(asCompany.status).toBe(200)
    expect(asCompany.body).toEqual({ items: [forCompany], nextCursor: null })
  })

  it('cada Match trae el contacto de su propia persona', async () => {
    const [company, older, newer] = await Promise.all([
      createCompany(),
      createPerson(),
      createPerson(),
    ])
    await createMatch(older, company, { createdAt: new Date(Date.UTC(2026, 0, 1)) })
    await createMatch(newer, company, { createdAt: new Date(Date.UTC(2026, 0, 2)) })
    const items: MatchDetail[] = (await listMatches(company.headers).expect(200)).body.items
    expect(items.map(({ counterpartContact }) => counterpartContact.email)).toEqual([
      newer.accountEmail,
      older.accountEmail,
    ])
  })

  it.each(['CANDIDATE', 'EMPLOYER'] as const)(
    'sin Matches, %s recibe una lista vacía',
    async (role) => {
      await matched()
      const { headers } = await loginAs(role)
      expect((await listMatches(headers).expect(200)).body).toEqual({ items: [], nextCursor: null })
    },
  )

  it('pagina de a 20, del más nuevo al más antiguo, sin saltar ni repetir', async () => {
    const [company, person] = await Promise.all([createCompany(), createPerson()])
    const at = (day: number) => new Date(Date.UTC(2026, 0, day))
    // Las posiciones 20 y 21 empatan en fecha, justo en el corte de página.
    const rows = Array.from({ length: 22 }, (_, i) => ({
      id: matchId(i + 1),
      createdAt: at(i === 1 || i === 2 ? 3 : i + 1),
    }))
    for (const row of rows) await createMatch(person, company, row)
    const newestFirst = rows.map(({ id }) => id).reverse()

    const first = (await listMatches(company.headers).expect(200)).body
    expect(first.items.map(({ id }: { id: string }) => id)).toEqual(newestFirst.slice(0, 20))
    expect(first.nextCursor).toBe(matchId(3))
    const second = (await listMatches(company.headers, { cursor: first.nextCursor }).expect(200))
      .body
    expect(second.items.map(({ id }: { id: string }) => id)).toEqual(newestFirst.slice(20))
    expect(second.nextCursor).toBeNull()
  })

  it('con 20 justos no hay otra página', async () => {
    const [company, person] = await Promise.all([createCompany(), createPerson()])
    for (let i = 0; i < 20; i++) await createMatch(person, company)
    const { body } = await listMatches(person.headers).expect(200)
    expect(body.items).toHaveLength(20)
    expect(body.nextCursor).toBeNull()
  })

  it('con una oferta trae solo los suyos, también al cambiar de página', async () => {
    const [company, person] = await Promise.all([createCompany(), createPerson()])
    const job = await createJobOffer(company.profileId)
    const own: string[] = []
    for (let day = 1; day <= 21; day++) {
      const createdAt = new Date(Date.UTC(2026, 0, day))
      const { match } = await createMatch(await createPerson(), company, { createdAt }, job)
      own.unshift(match.id)
      // De otra oferta, mezclados entre los que se piden.
      if (day % 7 === 0) await createMatch(person, company, { createdAt })
    }

    const query = { jobOfferId: job.id }
    const first = (await listMatches(company.headers, query).expect(200)).body
    expect(first.items.map(({ id }: { id: string }) => id)).toEqual(own.slice(0, 20))
    const second = (
      await listMatches(company.headers, { ...query, cursor: first.nextCursor }).expect(200)
    ).body
    expect(second.items.map(({ id }: { id: string }) => id)).toEqual(own.slice(20))
    expect(second.nextCursor).toBeNull()
  })

  it('con la oferta de otra empresa, la lista viene vacía', async () => {
    const { forPerson } = await matched()
    const outsider = await createCompany()
    const { body } = await listMatches(outsider.headers, {
      jobOfferId: forPerson.jobOffer.id,
    }).expect(200)
    expect(body).toEqual({ items: [], nextCursor: null })
  })

  it.each([
    ['cursor', 'no-es-un-id'],
    ['cursor', ''],
    ['jobOfferId', 'no-es-un-id'],
  ])('con %s inválido (%j) da 400', async (path, value) => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await listMatches(headers, { [path]: value })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ path }] })
  })
})

describe('GET /matches/:id', () => {
  it('a la persona le da el contacto de la empresa y solo ese', async () => {
    const { person, match, forPerson } = await matched()
    const res = await getMatch(person.headers, match.id)
    expect(res.status).toBe(200)
    expect(res.body).toEqual(forPerson)
  })

  it('a la empresa le da el contacto de la persona y solo ese', async () => {
    const { company, match, forCompany } = await matched()
    const res = await getMatch(company.headers, match.id)
    expect(res.status).toBe(200)
    expect(res.body).toEqual(forCompany)
  })

  it.each(['CANDIDATE', 'EMPLOYER'] as const)(
    'quien no participa (%s), un id inexistente o mal formado reciben 404',
    async (role) => {
      const { company, person, match } = await matched()
      const outsider = await loginAs(role)
      const participant = role === 'CANDIDATE' ? person : company
      const responses = [
        await getMatch(outsider.headers, match.id),
        await getMatch(participant.headers, randomUUID()),
        await getMatch(participant.headers, 'no-es-un-id'),
      ]
      for (const res of responses) {
        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('NOT_FOUND')
      }
    },
  )

  it('una persona sin perfil recibe 404 y una lista vacía', async () => {
    const { match } = await matched()
    const { headers } = await loginWithoutProfile()
    expect((await getMatch(headers, match.id)).status).toBe(404)
    expect((await listMatches(headers).expect(200)).body).toEqual({ items: [], nextCursor: null })
  })
})

it('sin contacto en el perfil de la empresa da null, nunca el email de la cuenta', async () => {
  const { company, person, application } = await scenario()
  await testPrisma.employerProfile.update({
    where: { id: company.profileId },
    data: { contactEmail: null, phone: null },
  })
  const created = await confirm(person.headers, { applicationId: application.id }).expect(201)
  expect(created.body.counterpartContact).toEqual({ email: null, phone: null })
  const detail = await getMatch(person.headers, created.body.id).expect(200)
  const list = await listMatches(person.headers).expect(200)
  expect([detail.body, ...list.body.items]).toEqual([created.body, created.body])
  expect(created.text + detail.text + list.text).not.toContain(company.accountEmail)
})

describe.each([
  ['GET /matches', MATCHES],
  ['GET /matches/:id', `${MATCHES}/${randomUUID()}`],
])('%s sin sesión', (_name, url) => {
  it('da 401', async () => {
    const res = await request(app).get(url)
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('UNAUTHENTICATED')
  })
})
