import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/lib/logger'
import { storage } from '../../src/storage'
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

function postLogo(headers: AuthHeaders) {
  return request(app).post('/api/v1/employers/me/logo').set(headers)
}

function sendLogo(headers: AuthHeaders, buffer = png, filename = 'logo.png') {
  return postLogo(headers).attach('file', buffer, filename)
}

function getFile(id: string) {
  return request(app).get(`/api/v1/files/${id}`)
}

async function expectOnlyCurrentLogo(userId: string) {
  const { logoFile } = await testPrisma.employerProfile.findUniqueOrThrow({
    where: { userId },
    select: { logoFile: true },
  })
  expect(await testPrisma.file.findMany({ where: { ownerUserId: userId } })).toEqual([logoFile])
  expect(await newFiles()).toEqual([logoFile!.storageKey])
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /employers/me/logo', () => {
  it('guarda el logo y cualquiera lo puede ver', async () => {
    const { profileId, headers } = await loginAs('EMPLOYER')
    const res = await sendLogo(headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      id: profileId,
      companyName: 'Acme',
      description: null,
      city: null,
      country: null,
      contactEmail: null,
      phone: null,
      website: null,
      logoFileId: expect.any(String),
      imageFileId: null,
      imageShape: null,
    })
    const profile = await request(app).get(`/api/v1/employers/${profileId}`)
    expect(profile.body.logoFileId).toBe(res.body.logoFileId)
    const logo = await getFile(res.body.logoFileId)
    expect(logo.status).toBe(200)
    expect(logo.headers['content-type']).toBe('image/png')
    expect(logo.body).toEqual(await cleanImage(png))
  })

  it('reemplazar el logo borra el anterior', async () => {
    const { userId, headers } = await loginAs('EMPLOYER')
    const previous = await sendLogo(headers)
    const res = await sendLogo(headers, sampleFile('webp'), 'logo.webp')
    expect(res.status).toBe(200)
    expect((await getFile(previous.body.logoFileId)).status).toBe(404)
    expect((await getFile(res.body.logoFileId)).headers['content-type']).toBe('image/webp')
    await expectOnlyCurrentLogo(userId)
  })

  it('dos subidas a la vez dejan un solo logo', async () => {
    const { userId, headers } = await loginAs('EMPLOYER')
    const results = await raceOnProfiles([sendLogo(headers), sendLogo(headers)])
    expect(results.map((res) => res.status)).toEqual([200, 200])
    await expectOnlyCurrentLogo(userId)
  })

  it('si el cambio falla en la base, sigue el logo anterior y no sobra el nuevo', async () => {
    const { userId, profileId, headers } = await loginAs('EMPLOYER')
    const previous = (await sendLogo(headers)).body.logoFileId
    // Un archivo que usa una oferta no se puede borrar: la transacción falla en su último paso.
    const job = await createJobOffer(profileId)
    await testPrisma.jobOffer.update({ where: { id: job.id }, data: { imageFileId: previous } })
    expect((await sendLogo(headers)).status).toBe(500)
    expect((await getFile(previous)).status).toBe(200)
    const profile = await request(app).get(`/api/v1/employers/${profileId}`)
    expect(profile.body.logoFileId).toBe(previous)
    await expectOnlyCurrentLogo(userId)
  })

  it('si el archivo anterior no se puede borrar, da 200 igual y queda en el log', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const previous = await sendLogo(headers)
    const { storageKey } = await testPrisma.file.findUniqueOrThrow({
      where: { id: previous.body.logoFileId },
    })
    const failure = new Error('disco dañado')
    vi.spyOn(storage, 'delete').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    expect((await sendLogo(headers)).status).toBe(200)
    // Sin la clave no habría cómo encontrar el archivo que sobra.
    expect(error.mock.calls).toEqual([[{ err: failure, storageKey }, expect.any(String)]])
  })

  it('sin perfil da 404 y no guarda el archivo', async () => {
    const { userId, headers } = await loginWithoutProfile()
    const res = await sendLogo(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Completa el perfil de tu empresa.',
    })
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await newFiles()).toEqual([])
  })

  it.each([
    ['un PDF', sampleFile('pdf'), 'logo.pdf'],
    ['un texto llamado logo.png', Buffer.from('no soy una imagen'), 'logo.png'],
  ])('un archivo que no es imagen da 415: %s', async (_case, buffer, filename) => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await sendLogo(headers, buffer, filename)
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })

  it('sobre 3 MB da 413', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await sendLogo(headers, sampleFile('png', 3 * MB + 1))
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('FILE_TOO_LARGE')
  })

  it('sin archivo da 400', async () => {
    const { headers } = await loginAs('EMPLOYER')
    const res = await postLogo(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })
})
