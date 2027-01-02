import { randomUUID } from 'node:crypto'
import { ERROR_MESSAGES } from '@swipzen/shared/common'
import {
  CandidateProfileSchema,
  EducationSchema,
  ExperienceSchema,
} from '@swipzen/shared/candidate'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { loginWithoutProfile, type AuthHeaders } from './helpers'

const app = testApp()

const experience = {
  company: 'Acme',
  position: 'Analista contable',
  startDate: '2020-01-01',
  endDate: '2022-12-31',
  description: 'Cierre mensual y conciliaciones.',
}
const education = {
  institution: 'Universidad de Prueba',
  degree: 'Contador auditor',
  field: 'Auditoría',
  startDate: '2020-01-01',
  endDate: '2022-12-31',
}

const periodErrors: [string, string, object][] = [
  ['el inicio ausente', 'startDate', { startDate: undefined }],
  ['un día que no existe', 'startDate', { startDate: '2021-02-30' }],
  ['un inicio con hora', 'startDate', { startDate: '2020-01-01T00:00:00Z' }],
  ['un inicio antes de 1900', 'startDate', { startDate: '0202-01-01' }],
  ['un inicio en el año 2202', 'startDate', { startDate: '2202-01-01', endDate: null }],
  ['un término mal escrito', 'endDate', { endDate: '31-12-2022' }],
  ['un término en el año 2202', 'endDate', { endDate: '2202-12-31' }],
  ['un término anterior al inicio', 'endDate', { endDate: '2019-12-31' }],
]

const lists = [
  {
    list: 'experiences',
    form: experience,
    schema: ExperienceSchema.strict(),
    optional: { endDate: null, description: null },
    invalid: [
      ['la empresa ausente', 'company', { company: undefined }],
      ['una empresa de 121 caracteres', 'company', { company: 'a'.repeat(121) }],
      ['un cargo de espacios', 'position', { position: '  ' }],
      ['una descripción de 2001 caracteres', 'description', { description: 'a'.repeat(2001) }],
      ...periodErrors,
    ],
  },
  {
    list: 'educations',
    form: education,
    schema: EducationSchema.strict(),
    optional: { endDate: null, field: null },
    invalid: [
      ['la institución ausente', 'institution', { institution: undefined }],
      ['una institución de 121 caracteres', 'institution', { institution: 'a'.repeat(121) }],
      ['un título de espacios', 'degree', { degree: '  ' }],
      ['un área de 121 caracteres', 'field', { field: 'a'.repeat(121) }],
      ...periodErrors,
    ],
  },
] satisfies { invalid: [string, string, object][]; [key: string]: unknown }[]

describe.each(lists)('/candidates/me/$list', ({ list, form, schema, optional, invalid }) => {
  const url = `/api/v1/candidates/me/${list}`

  function getList(headers: AuthHeaders) {
    return request(app).get(url).set(headers)
  }

  function post(headers: AuthHeaders, body: object = form) {
    return request(app).post(url).set(headers).send(body)
  }

  function put(headers: AuthHeaders, id: string, body: object = form) {
    return request(app).put(`${url}/${id}`).set(headers).send(body)
  }

  function remove(headers: AuthHeaders, id: string) {
    return request(app).delete(`${url}/${id}`).set(headers)
  }

  it('crea un ítem y lo devuelve en la lista', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await post(headers)
    expect(res.status).toBe(201)
    expect(schema.parse(res.body)).toEqual({ id: expect.any(String), ...form })
    const saved = await getList(headers)
    expect(saved.status).toBe(200)
    expect(saved.body).toEqual([res.body])
  })

  it('ordena por inicio y luego por creación, lo más nuevo primero, igual que el perfil', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const ids: Record<string, string> = {}
    for (const [name, startDate] of [
      ['firstOfTie', '2020-01-01'],
      ['newest', '2021-05-01'],
      ['oldest', '2018-05-01'],
      ['secondOfTie', '2020-01-01'],
    ] as const) {
      ids[name] = (await post(headers, { ...form, startDate })).body.id
    }
    const { body } = await getList(headers)
    expect(body.map((item: { id: string }) => item.id)).toEqual([
      ids.newest,
      ids.secondOfTie,
      ids.firstOfTie,
      ids.oldest,
    ])
    const profile = await request(app).get('/api/v1/candidates/me').set(headers)
    expect(profile.body[list]).toEqual(body)
  })

  it('un año lejano que ya estaba guardado se sigue leyendo', async () => {
    const { headers, profileId } = await loginAs('CANDIDATE')
    const data = { candidateId: profileId, startDate: new Date('2202-01-01'), endDate: null }
    if (list === 'experiences') {
      await testPrisma.candidateExperience.create({ data: { ...experience, ...data } })
    } else {
      await testPrisma.candidateEducation.create({ data: { ...education, ...data } })
    }
    const { status, body } = await getList(headers)
    expect(status).toBe(200)
    expect(schema.parse(body[0])).toMatchObject({ startDate: '2202-01-01' })
    const profile = await request(app).get('/api/v1/candidates/me').set(headers)
    expect(CandidateProfileSchema.safeParse(profile.body).success).toBe(true)
    expect(profile.body[list]).toEqual(body)
  })

  it('con 50 no se puede agregar otra, hasta que se elimina una', async () => {
    const { headers, profileId } = await loginAs('CANDIDATE')
    const dates = { startDate: new Date(form.startDate), endDate: new Date(form.endDate) }
    const data = { candidateId: profileId, ...dates }
    if (list === 'experiences') {
      const row = { ...experience, ...data }
      await testPrisma.candidateExperience.createMany({ data: Array(49).fill(row) })
    } else {
      const row = { ...education, ...data }
      await testPrisma.candidateEducation.createMany({ data: Array(49).fill(row) })
    }
    const last = await post(headers)
    expect(last.status).toBe(201)
    const res = await post(headers)
    expect(res.status).toBe(400)
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Ya llegaste al máximo de 50. Elimina una para agregar otra.',
    })
    await remove(headers, last.body.id)
    expect((await post(headers)).status).toBe(201)
  })

  it('la lista solo trae lo propio', async () => {
    const other = await loginAs('CANDIDATE')
    await post(other.headers)
    const { headers } = await loginAs('CANDIDATE')
    expect((await getList(headers)).body).toEqual([])
  })

  it('sin perfil, la lista está vacía y crear da 404', async () => {
    const { headers } = await loginWithoutProfile()
    const listed = await getList(headers)
    expect(listed.status).toBe(200)
    expect(listed.body).toEqual([])
    const res = await post(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Completa tu perfil.' })
  })

  it('edita un ítem, y lo opcional que no llega queda en null', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const { id } = (await post(headers)).body
    const untouched = (await post(headers, { ...form, startDate: '2019-01-01' })).body
    const cleared = Object.fromEntries(Object.keys(optional).map((key) => [key, undefined]))
    const res = await put(headers, id, { ...form, ...cleared, startDate: '2024-02-29' })
    expect(res.status).toBe(200)
    expect(schema.parse(res.body)).toEqual({ id, ...form, ...optional, startDate: '2024-02-29' })
    expect((await getList(headers)).body).toEqual([res.body, untouched])
  })

  it('ignora id y candidateId en el body', async () => {
    const other = await loginAs('CANDIDATE')
    const { headers } = await loginAs('CANDIDATE')
    const extra = { ...form, id: randomUUID(), candidateId: other.profileId }
    const created = await post(headers, extra)
    expect(created.status).toBe(201)
    expect(created.body.id).not.toBe(extra.id)
    const edited = await put(headers, created.body.id, extra)
    expect(edited.status).toBe(200)
    expect((await getList(headers)).body).toEqual([created.body])
    expect((await getList(other.headers)).body).toEqual([])
  })

  it('borra solo ese ítem', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const { id } = (await post(headers)).body
    const kept = (await post(headers)).body
    const res = await remove(headers, id)
    expect(res.status).toBe(204)
    expect((await getList(headers)).body).toEqual([kept])
    expect((await remove(headers, id)).status).toBe(404)
  })

  it('editar o borrar lo ajeno responde igual que lo inexistente y no lo cambia', async () => {
    const owner = await loginAs('CANDIDATE')
    const item = (await post(owner.headers)).body
    const { headers } = await loginAs('CANDIDATE')
    const changed = { ...form, startDate: '2010-01-01' }
    for (const id of [item.id, randomUUID(), '123']) {
      for (const res of [await put(headers, id, changed), await remove(headers, id)]) {
        expect(res.status).toBe(404)
        expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: ERROR_MESSAGES.NOT_FOUND })
      }
    }
    expect((await getList(owner.headers)).body).toEqual([item])
  })

  it.each(invalid)('da 400 con %s, al crear y al editar', async (_case, path, wrong) => {
    const { headers } = await loginAs('CANDIDATE')
    const item = (await post(headers)).body
    const body = { ...form, ...wrong }
    for (const res of [await post(headers, body), await put(headers, item.id, body)]) {
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
    }
    expect((await getList(headers)).body).toEqual([item])
  })
})
