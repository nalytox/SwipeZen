import type { ImageShape } from '@swipzen/shared/common'
import { EmployerProfileSchema } from '@swipzen/shared/employer'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { cleanImage } from '../../src/storage/cleanImage'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createJobOffer, sampleFile } from '../helpers/factories'
import { loginWithoutProfile, raceOnProfiles, trackNewFiles, type AuthHeaders } from './helpers'

const MB = 1024 * 1024
const app = testApp()
const png = sampleFile('png')
const newFiles = trackNewFiles()

function postImage(headers: AuthHeaders, query: object) {
  return request(app).post('/api/v1/employers/me/image').query(query).set(headers)
}

function sendImage(headers: AuthHeaders, shape: ImageShape = 'WIDE', buffer = png) {
  return postImage(headers, { shape }).attach('file', buffer, 'imagen.png')
}

function deleteImage(headers: AuthHeaders) {
  return request(app).delete('/api/v1/employers/me/image').set(headers)
}

function sendLogo(headers: AuthHeaders) {
  return request(app).post('/api/v1/employers/me/logo').set(headers).attach('file', png, 'logo.png')
}

function getFile(id: string) {
  return request(app).get(`/api/v1/files/${id}`)
}

async function expectOnlyCurrentImage(userId: string) {
  const { imageFile } = await testPrisma.employerProfile.findUniqueOrThrow({
    where: { userId },
    select: { imageFile: true },
  })
  expect(await testPrisma.file.findMany({ where: { ownerUserId: userId } })).toEqual([imageFile])
  expect(await newFiles()).toEqual([imageFile!.storageKey])
}

describe('POST /employers/me/image', () => {
  it.each(['WIDE', 'SQUARE'] as const)(
    'guarda una imagen %s y cualquiera la puede ver',
    async (imageShape) => {
      const { profileId, headers } = await loginAs('EMPLOYER')
      const res = await sendImage(headers, imageShape)
      expect(res.status).toBe(200)
      expect(EmployerProfileSchema.parse(res.body)).toMatchObject({ id: profileId, imageShape })
      const { imageFileId } = res.body
      const profile = await request(app).get(`/api/v1/employers/${profileId}`)
      expect(profile.body).toMatchObject({ imageFileId, imageShape })
      const image = await getFile(imageFileId)
      expect(image.status).toBe(200)
      expect(image.headers['content-type']).toBe('image/png')
      expect(image.body).toEqual(await cleanImage(png))
      const { kind } = await testPrisma.file.findUniqueOrThrow({ where: { id: imageFileId } })
      expect(kind).toBe('COMPANY_IMAGE')
    },
  )

  it('reemplazarla cambia también la forma y borra la anterior', async () => {
    const { userId, headers } = await loginAs('EMPLOYER')
    const previous = await sendImage(headers, 'WIDE')
    const res = await sendImage(headers, 'SQUARE', sampleFile('webp'))
    expect(res.status).toBe(200)
    expect(res.body.imageShape).toBe('SQUARE')
    expect((await getFile(previous.body.imageFileId)).status).toBe(404)
    expect((await getFile(res.body.imageFileId)).headers['content-type']).toBe('image/webp')
    await expectOnlyCurrentImage(userId)
  })

  it('dos subidas a la vez dejan una sola imagen', async () => {
    const { userId, headers } = await loginAs('EMPLOYER')
    const results = await raceOnProfiles([sendImage(headers), sendImage(headers)])
    expect(results.map((res) => res.status)).toEqual([200, 200])
    await expectOnlyCurrentImage(userId)
  })

  it('si el cambio falla en la base, sigue la imagen anterior y no sobra la nueva', async () => {
    const { userId, profileId, headers } = await loginAs('EMPLOYER')
    const { imageFileId } = (await sendImage(headers, 'WIDE')).body
    // Un archivo que usa una oferta no se puede borrar: la transacción falla en su último paso.
    const job = await createJobOffer(profileId)
    await testPrisma.jobOffer.update({ where: { id: job.id }, data: { imageFileId } })
    expect((await sendImage(headers, 'SQUARE')).status).toBe(500)
    const profile = await request(app).get(`/api/v1/employers/${profileId}`)
    expect(profile.body).toMatchObject({ imageFileId, imageShape: 'WIDE' })
    await expectOnlyCurrentImage(userId)
  })

  it('subir la imagen no cambia el logo, ni al revés', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const { logoFileId } = (await sendLogo(headers)).body
    const image = await sendImage(headers, 'SQUARE')
    expect(image.status).toBe(200)
    expect(image.body.logoFileId).toBe(logoFileId)
    expect((await getFile(logoFileId)).status).toBe(200)
    const { imageFileId } = image.body
    const logo = await sendLogo(headers)
    expect(logo.body).toMatchObject({ imageFileId, imageShape: 'SQUARE' })
    expect((await getFile(imageFileId)).status).toBe(200)
  })

  it('sin perfil da 404 y no guarda el archivo', async () => {
    const { userId, headers } = await loginWithoutProfile()
    const res = await sendImage(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Completa el perfil de tu empresa.',
    })
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await newFiles()).toEqual([])
  })

  it.each([
    ['ausente', {}],
    ['que no existe', { shape: 'ROUND' }],
  ])('una forma %s da 400 antes de mirar el archivo', async (_case, query) => {
    const { headers } = await loginAs('EMPLOYER')
    // Si se mirara primero el archivo, un PDF daría 415.
    const res = await postImage(headers, query).attach('file', sampleFile('pdf'), 'imagen.png')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.details).toEqual([{ path: 'shape', message: expect.any(String) }])
  })

  it('sin archivo da 400', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await postImage(headers, { shape: 'WIDE' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('un PDF da 415', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await sendImage(headers, 'WIDE', sampleFile('pdf'))
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })

  it('sobre 3 MB da 413', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await sendImage(headers, 'WIDE', sampleFile('png', 3 * MB + 1))
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('FILE_TOO_LARGE')
  })
})

describe('DELETE /employers/me/image', () => {
  const withoutImage = { imageFileId: null, imageShape: null }

  it('deja la imagen y su forma en null y borra el archivo', async () => {
    const { userId, profileId, headers } = await loginAs('EMPLOYER')
    const { imageFileId } = (await sendImage(headers)).body
    const res = await deleteImage(headers)
    expect(res.status).toBe(200)
    expect(EmployerProfileSchema.parse(res.body)).toMatchObject({ id: profileId, ...withoutImage })
    const profile = await request(app).get(`/api/v1/employers/${profileId}`)
    expect(profile.body).toMatchObject(withoutImage)
    expect((await getFile(imageFileId)).status).toBe(404)
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await newFiles()).toEqual([])
  })

  it('quitarla otra vez responde lo mismo', async () => {
    const { headers } = await loginAs('EMPLOYER')
    await sendImage(headers)
    await deleteImage(headers)
    const res = await deleteImage(headers)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject(withoutImage)
  })

  it('no toca el logo', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const { logoFileId } = (await sendLogo(headers)).body
    await sendImage(headers)
    const res = await deleteImage(headers)
    expect(res.body).toMatchObject({ logoFileId, ...withoutImage })
    expect((await getFile(logoFileId)).status).toBe(200)
  })

  it('sin perfil da 404', async () => {
    const { headers } = await loginWithoutProfile()
    const res = await deleteImage(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Completa el perfil de tu empresa.',
    })
  })
})
