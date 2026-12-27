import type { ApplicationStatus, FileKind } from '@swipzen/shared/common'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../src/generated/prisma/client'
import { signAccessToken } from '../../src/lib/jwt'
import { applyTransition } from '../../src/modules/applications/application-status'
import { saveUpload, storage } from '../../src/storage'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createApplication, createJobOffer, sampleFile } from '../helpers/factories'

type AuthHeaders = { Authorization: string }
type PrivateKind = Extract<FileKind, 'CV' | 'PHOTO'>

const app = testApp()
const content = {
  CV: { buffer: sampleFile('pdf'), mime: 'application/pdf', originalName: 'Currículum Ñandú.pdf' },
  PHOTO: { buffer: sampleFile('png'), mime: 'image/png', originalName: 'foto.png' },
}
const kinds: PrivateKind[] = ['CV', 'PHOTO']

function withStatuses(statuses: ApplicationStatus[]) {
  return kinds.flatMap((kind) => statuses.map((status) => ({ kind, status })))
}

function get(id: string, headers: AuthHeaders) {
  return request(app).get(`/api/v1/files/${id}`).set(headers).responseType('blob')
}

async function saveResume(candidateId: string, ownerUserId: string, isCurrent: boolean) {
  const { id: fileId } = await saveUpload({ ownerUserId, kind: 'CV', ...content.CV })
  return testPrisma.resume.create({ data: { candidateId, fileId, isCurrent } })
}

async function savePhoto(candidateId: string, ownerUserId: string) {
  const { id: photoFileId } = await saveUpload({ ownerUserId, kind: 'PHOTO', ...content.PHOTO })
  await testPrisma.candidateProfile.update({ where: { id: candidateId }, data: { photoFileId } })
  return photoFileId
}

async function createCandidateWithFiles() {
  const { userId, profileId, headers } = await loginAs('CANDIDATE')
  const resume = await saveResume(profileId, userId, true)
  const photoId = await savePhoto(profileId, userId)
  const files: Record<PrivateKind, string> = { CV: resume.fileId, PHOTO: photoId }
  return { userId, profileId, headers, resume, files }
}

type Candidate = Awaited<ReturnType<typeof createCandidateWithFiles>>

async function apply(
  candidate: Candidate,
  employerId: string,
  status: ApplicationStatus,
  resumeId = candidate.resume.id,
) {
  const { id: jobOfferId } = await createJobOffer(employerId)
  return createApplication({ candidateId: candidate.profileId, jobOfferId, resumeId, status })
}

async function setup(status: ApplicationStatus = 'PENDING') {
  const candidate = await createCandidateWithFiles()
  const employer = await loginAs('EMPLOYER')
  const application = await apply(candidate, employer.profileId, status)
  return { candidate, employer, application }
}

async function expectAllowed(id: string, headers: AuthHeaders, kind: PrivateKind) {
  const res = await get(id, headers)
  expect(res.status).toBe(200)
  expect(res.body).toEqual(content[kind].buffer)
}

async function expectForbidden(id: string, headers: AuthHeaders) {
  const getStream = vi.spyOn(storage, 'getStream')
  const res = await get(id, headers)
  expect(res.status).toBe(403)
  // La respuesta completa es el error: nada del archivo ni de su nombre.
  expect(JSON.parse(res.body.toString())).toEqual({
    error: { code: 'FORBIDDEN', message: expect.any(String) },
  })
  expect(res.headers['content-type']).toMatch(/^application\/json/)
  expect(res.headers['content-disposition']).toBeUndefined()
  expect(getStream).not.toHaveBeenCalled()
  getStream.mockRestore()
}

describe('GET /files/:id pedido por una empresa', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(withStatuses(['PENDING', 'ACCEPTED', 'MATCH']))(
    '$kind con la postulación en $status se ve',
    async ({ kind, status }) => {
      const { candidate, employer } = await setup(status)
      await expectAllowed(candidate.files[kind], employer.headers, kind)
    },
  )

  it.each(withStatuses(['REJECTED', 'WITHDRAWN']))(
    '$kind con la postulación en $status da 403',
    async ({ kind, status }) => {
      const { candidate, employer } = await setup(status)
      await expectForbidden(candidate.files[kind], employer.headers)
    },
  )

  it.each(kinds)('%s deja de verse cuando el candidato se retira', async (kind) => {
    const { candidate, employer, application } = await setup()
    await expectAllowed(candidate.files[kind], employer.headers, kind)
    await testPrisma.$transaction((tx) => applyTransition(tx, application.id, 'WITHDRAW'))
    await expectForbidden(candidate.files[kind], employer.headers)
  })

  it.each(kinds)('%s llega con las mismas cabeceras que recibe el dueño', async (kind) => {
    const { candidate, employer } = await setup()
    const own = await get(candidate.files[kind], candidate.headers)
    const res = await get(candidate.files[kind], employer.headers)
    expect({ ...res.headers, date: null }).toEqual({ ...own.headers, date: null })
    expect(res.headers).toMatchObject({
      'content-type': content[kind].mime,
      'content-disposition':
        kind === 'CV'
          ? expect.stringMatching(/^attachment;.*filename\*=UTF-8''Curr%C3%ADculum/)
          : 'inline',
      'cache-control': 'private, no-store',
    })
  })

  it.each(kinds)('%s da 403 a una empresa sin postulaciones', async (kind) => {
    const candidate = await createCandidateWithFiles()
    const { headers, profileId } = await loginAs('EMPLOYER')
    await createJobOffer(profileId)
    await expectForbidden(candidate.files[kind], headers)
  })

  it.each(kinds)('%s da 403 a otra empresa, aunque tenga otros postulantes', async (kind) => {
    const { candidate } = await setup()
    const other = await setup()
    await expectForbidden(candidate.files[kind], other.employer.headers)
  })

  it.each(kinds)('%s da 403 con un token de candidato', async (kind) => {
    const { candidate, employer } = await setup()
    const token = signAccessToken({ id: employer.userId, role: 'CANDIDATE' })
    await expectForbidden(candidate.files[kind], { Authorization: `Bearer ${token}` })
  })

  it('ve el CV con que se postuló aunque ya no sea el vigente, y no el nuevo', async () => {
    const { candidate, employer } = await setup()
    await testPrisma.resume.update({
      where: { id: candidate.resume.id },
      data: { isCurrent: false },
    })
    const newer = await saveResume(candidate.profileId, candidate.userId, true)
    await expectAllowed(candidate.files.CV, employer.headers, 'CV')
    await expectForbidden(newer.fileId, employer.headers)
  })

  it('no ve un CV anterior al de la postulación', async () => {
    const { candidate, employer } = await setup()
    const older = await saveResume(candidate.profileId, candidate.userId, false)
    await expectForbidden(older.fileId, employer.headers)
  })

  it('ve la foto vigente y no la que el candidato reemplazó', async () => {
    const { candidate, employer } = await setup()
    const newPhotoId = await savePhoto(candidate.profileId, candidate.userId)
    await expectAllowed(newPhotoId, employer.headers, 'PHOTO')
    await expectForbidden(candidate.files.PHOTO, employer.headers)
  })

  it('con una postulación retirada y otra activa ve la foto y solo el CV de la activa', async () => {
    const { candidate, employer } = await setup('WITHDRAWN')
    const active = await saveResume(candidate.profileId, candidate.userId, false)
    await apply(candidate, employer.profileId, 'PENDING', active.id)
    await expectAllowed(candidate.files.PHOTO, employer.headers, 'PHOTO')
    await expectAllowed(active.fileId, employer.headers, 'CV')
    await expectForbidden(candidate.files.CV, employer.headers)
  })

  it.each(kinds)('%s da 403 si la postulación activa es con otra empresa', async (kind) => {
    const { candidate, employer } = await setup('WITHDRAWN')
    const other = await loginAs('EMPLOYER')
    await apply(candidate, other.profileId, 'PENDING')
    await expectForbidden(candidate.files[kind], employer.headers)
    await expectAllowed(candidate.files[kind], other.headers, kind)
  })

  it.each<[string, Prisma.JobOfferUncheckedUpdateInput]>([
    ['pausada', { status: 'PAUSED' }],
    ['cerrada', { status: 'CLOSED' }],
    ['borrada', { deletedAt: new Date() }],
  ])('una oferta %s no quita el acceso', async (_case, data) => {
    const { candidate, employer, application } = await setup()
    await testPrisma.jobOffer.update({ where: { id: application.jobOfferId }, data })
    for (const kind of kinds) await expectAllowed(candidate.files[kind], employer.headers, kind)
  })
})
