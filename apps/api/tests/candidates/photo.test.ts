import { CandidateProfileSchema } from '@swipzen/shared/candidate'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/lib/logger'
import { storage } from '../../src/storage'
import { cleanImage } from '../../src/storage/cleanImage'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createEmployer, createJobOffer, sampleFile } from '../helpers/factories'
import { loginWithoutProfile, raceOnProfiles, trackNewFiles, type AuthHeaders } from './helpers'

const MB = 1024 * 1024
const app = testApp()
const png = sampleFile('png')
const newFiles = trackNewFiles()

function postPhoto(headers: Partial<AuthHeaders>) {
  return request(app).post('/api/v1/candidates/me/photo').set(headers)
}

function sendPhoto(headers: AuthHeaders, buffer = png, filename = 'foto.png') {
  return postPhoto(headers).attach('file', buffer, filename)
}

function getFile(id: string, headers: Partial<AuthHeaders> = {}) {
  return request(app).get(`/api/v1/files/${id}`).set(headers)
}

async function expectOnlyCurrentPhoto(userId: string) {
  const { photoFile } = await testPrisma.candidateProfile.findUniqueOrThrow({
    where: { userId },
    select: { photoFile: true },
  })
  expect(await testPrisma.file.findMany({ where: { ownerUserId: userId } })).toEqual([photoFile])
  expect(await newFiles()).toEqual([photoFile!.storageKey])
}

// Un archivo que usa una oferta no se puede borrar: la transacción falla en su último paso.
async function blockDeletion(fileId: string) {
  const job = await createJobOffer((await createEmployer()).id)
  await testPrisma.jobOffer.update({ where: { id: job.id }, data: { imageFileId: fileId } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /candidates/me/photo', () => {
  it('guarda la foto y devuelve el perfil', async () => {
    const { profileId, headers } = await loginAs('CANDIDATE')
    const res = await sendPhoto(headers)
    expect(res.status).toBe(200)
    expect(CandidateProfileSchema.parse(res.body)).toEqual(res.body)
    expect(res.body).toMatchObject({ id: profileId, photoFileId: expect.any(String) })
    const me = await request(app).get('/api/v1/candidates/me').set(headers)
    expect(me.body).toEqual(res.body)
    const photo = await getFile(res.body.photoFileId, headers)
    expect(photo.status).toBe(200)
    expect(photo.headers['content-type']).toBe('image/png')
    expect(photo.body).toEqual(await cleanImage(png))
  })

  it('solo la ve su dueño: otro usuario recibe 403 y sin sesión da 401', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const { photoFileId } = (await sendPhoto(headers)).body
    for (const role of ['CANDIDATE', 'EMPLOYER'] as const) {
      const res = await getFile(photoFileId, (await loginAs(role)).headers)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    }
    expect((await getFile(photoFileId)).status).toBe(401)
  })

  it('reemplazar la foto borra la anterior', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const previous = await sendPhoto(headers)
    const res = await sendPhoto(headers, sampleFile('webp'), 'foto.webp')
    expect(res.status).toBe(200)
    expect((await getFile(previous.body.photoFileId, headers)).status).toBe(404)
    const photo = await getFile(res.body.photoFileId, headers)
    expect(photo.headers['content-type']).toBe('image/webp')
    await expectOnlyCurrentPhoto(userId)
  })

  it('dos subidas a la vez dejan una sola foto', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const results = await raceOnProfiles([sendPhoto(headers), sendPhoto(headers)])
    expect(results.map((res) => res.status)).toEqual([200, 200])
    await expectOnlyCurrentPhoto(userId)
  })

  it('si el cambio falla en la base, sigue la foto anterior y no sobra la nueva', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const { photoFileId } = (await sendPhoto(headers)).body
    await blockDeletion(photoFileId)
    const res = await sendPhoto(headers)
    expect(res.status).toBe(500)
    expect(res.body.error.code).toBe('INTERNAL')
    const me = await request(app).get('/api/v1/candidates/me').set(headers)
    expect(me.body.photoFileId).toBe(photoFileId)
    expect((await getFile(photoFileId, headers)).status).toBe(200)
    await expectOnlyCurrentPhoto(userId)
  })

  it('si tampoco se puede borrar la foto nueva, queda en el log junto al error original', async () => {
    const { headers } = await loginAs('CANDIDATE')
    await blockDeletion((await sendPhoto(headers)).body.photoFileId)
    const [previousKey] = await newFiles()
    const failure = new Error('disco dañado')
    vi.spyOn(storage, 'delete').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    expect((await sendPhoto(headers)).status).toBe(500)
    const storageKey = (await newFiles()).find((key) => key !== previousKey)
    const logged = error.mock.calls.map(([data]) => data)
    // Sin la clave no habría cómo encontrar el archivo que sobra.
    expect(logged).toEqual([
      { err: failure, storageKey },
      expect.objectContaining({ err: expect.objectContaining({ code: 'P2003' }) }),
    ])
  })

  it('si el archivo anterior no se puede borrar, da 200 igual y queda en el log', async () => {
    const { headers } = await loginAs('CANDIDATE')
    await sendPhoto(headers)
    const [storageKey] = await newFiles()
    const failure = new Error('disco dañado')
    vi.spyOn(storage, 'delete').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    expect((await sendPhoto(headers)).status).toBe(200)
    expect(error.mock.calls).toEqual([[{ err: failure, storageKey }, expect.any(String)]])
  })

  it('sin perfil da 404 y no guarda el archivo', async () => {
    const { userId, headers } = await loginWithoutProfile()
    const res = await sendPhoto(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Completa tu perfil.' })
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await newFiles()).toEqual([])
  })

  it('un PDF da 415', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await sendPhoto(headers, sampleFile('pdf'), 'foto.png')
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })

  it('sobre 3 MB da 413', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await sendPhoto(headers, sampleFile('png', 3 * MB + 1))
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('FILE_TOO_LARGE')
  })

  it('sin archivo da 400', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await postPhoto(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('sin sesión da 401 y un empleador recibe 403', async () => {
    const anonymous = await postPhoto({})
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await postPhoto((await loginAs('EMPLOYER')).headers)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
  })
})
