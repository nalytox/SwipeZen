import { randomUUID } from 'node:crypto'
import { EmployerPublicSchema, type ImageShape } from '@swipzen/shared/common'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createEmployer, createFile } from '../helpers/factories'
import { loginWithoutProfile, raceOnProfiles, type AuthHeaders } from './helpers'

const app = testApp()

const publicData = {
  companyName: 'Panadería Tres Hornos',
  description: 'Pan de masa madre para cafeterías y almacenes.',
  city: 'San Fernando',
  country: 'Chile',
  website: 'https://treshornos.example',
}
const contact = { contactEmail: 'personas@treshornos.example', phone: '+56 9 0000 0000' }
const form = { ...publicData, ...contact }
const withoutFiles = { logoFileId: null, imageFileId: null, imageShape: null }

function getMe(headers: AuthHeaders) {
  return request(app).get('/api/v1/employers/me').set(headers)
}

function putMe(headers: AuthHeaders, body: object) {
  return request(app).put('/api/v1/employers/me').set(headers).send(body)
}

function getPublic(id: string) {
  return request(app).get(`/api/v1/employers/${id}`)
}

function fillProfile(id: string) {
  return testPrisma.employerProfile.update({ where: { id }, data: form })
}

async function loginWithFiles(imageShape: ImageShape) {
  const session = await loginAs('EMPLOYER')
  const logo = await createFile(session.userId, 'LOGO')
  const image = await createFile(session.userId, 'COMPANY_IMAGE')
  const files = { logoFileId: logo.id, imageFileId: image.id, imageShape }
  await testPrisma.employerProfile.update({ where: { id: session.profileId }, data: files })
  return { ...session, files }
}

describe.each([
  ['get', '/employers/me'],
  ['put', '/employers/me'],
  ['post', '/employers/me/logo'],
  ['post', '/employers/me/image?shape=WIDE'],
  ['delete', '/employers/me/image'],
] as const)('permiso de %s %s', (method, path) => {
  it('sin sesión da 401', async () => {
    const res = await request(app)[method](`/api/v1${path}`)
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('un candidato recibe 403', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await request(app)[method](`/api/v1${path}`).set(headers)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('FORBIDDEN')
  })
})

describe('GET /employers/me', () => {
  it('devuelve el perfil propio con su contacto', async () => {
    await createEmployer()
    const { profileId, headers } = await loginAs('EMPLOYER')
    await fillProfile(profileId)
    const res = await getMe(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ id: profileId, ...form, ...withoutFiles })
  })

  it('trae el logo y la imagen de la empresa con su forma (D-028)', async () => {
    const { headers, files } = await loginWithFiles('SQUARE')
    expect((await getMe(headers)).body).toMatchObject(files)
  })

  it('antes del primer PUT da 404', async () => {
    const { headers } = await loginWithoutProfile()
    const res = await getMe(headers)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })
})

describe('PUT /employers/me', () => {
  it('el primer PUT crea el perfil', async () => {
    const { headers } = await loginWithoutProfile()
    const res = await putMe(headers, form)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ id: expect.any(String), ...form, ...withoutFiles })
    expect((await getMe(headers)).body).toEqual(res.body)
  })

  it('lo que no llega queda en null', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    await fillProfile(profileId)
    const { phone } = contact
    const res = await putMe(headers, { companyName: 'Tres Hornos', phone, city: '', website: '  ' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      id: profileId,
      companyName: 'Tres Hornos',
      description: null,
      city: null,
      country: null,
      contactEmail: null,
      phone,
      website: null,
      ...withoutFiles,
    })
    expect((await getMe(headers)).body).toEqual(res.body)
  })

  it('ignora los campos que no son del formulario', async () => {
    const other = await loginWithFiles('SQUARE')
    const { userId, profileId, files, headers } = await loginWithFiles('WIDE')
    const res = await putMe(headers, {
      ...form,
      id: other.profileId,
      userId: other.userId,
      ...other.files,
    })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ id: profileId, ...form, ...files })
    const saved = await testPrisma.employerProfile.findUnique({ where: { id: profileId } })
    expect(saved).toMatchObject({ userId, ...files })
  })

  it('dos primeros PUT a la vez dejan un solo perfil', async () => {
    const { userId, headers } = await loginWithoutProfile()
    const results = await raceOnProfiles([putMe(headers, form), putMe(headers, form)])
    expect(results.map((res) => res.status)).toEqual([200, 200])
    expect(await testPrisma.employerProfile.count({ where: { userId } })).toBe(1)
  })

  it.each([
    ['el nombre ausente', 'companyName', { companyName: undefined }],
    ['un nombre de espacios', 'companyName', { companyName: '   ' }],
    ['una descripción de 2001 caracteres', 'description', { description: 'a'.repeat(2001) }],
    ['el correo y el teléfono vacíos', 'contactEmail', { contactEmail: '', phone: '' }],
    ['un email de contacto inválido', 'contactEmail', { contactEmail: 'personas@' }],
    ['un teléfono con letras', 'phone', { phone: '9 0000 0000 anexo 2' }],
    ['un teléfono sin dígitos', 'phone', { phone: '--------' }],
    ['un sitio web sin https://', 'website', { website: 'treshornos.example' }],
    ['un sitio web javascript:', 'website', { website: 'javascript:alert(1)' }],
    ['un sitio web data:', 'website', { website: 'data:text/html,<script>alert(1)</script>' }],
    ['un carácter nulo en el sitio web', 'website', { website: `${form.website}/\0` }],
  ])('da 400 con %s', async (_case, path, invalid) => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await putMe(headers, { ...form, ...invalid })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path, message: expect.any(String) }])
  })
})

describe('GET /employers/:id', () => {
  it('se ve sin sesión y sin datos de contacto', async () => {
    const { id } = await createEmployer()
    await fillProfile(id)
    const res = await getPublic(id)
    expect(res.status).toBe(200)
    // El esquema es estricto: un campo de contacto que se cuele hace fallar el parse.
    expect(EmployerPublicSchema.parse(res.body)).toEqual({ id, ...publicData, ...withoutFiles })
  })

  it('trae el logo y la imagen de la empresa con su forma (D-028)', async () => {
    const { profileId, files } = await loginWithFiles('WIDE')
    expect((await getPublic(profileId)).body).toMatchObject(files)
  })

  it.each([
    ['que no existe', randomUUID()],
    ['mal formado', '123'],
  ])('un id %s da 404', async (_case, id) => {
    const res = await getPublic(id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })
})
