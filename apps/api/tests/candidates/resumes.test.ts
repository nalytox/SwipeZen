import { ResumeSchema, type Resume } from '@swipzen/shared/candidate'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { prisma } from '../../src/lib/prisma'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { sampleFile } from '../helpers/factories'
import { loginWithoutProfile, raceOnProfiles, trackNewFiles, type AuthHeaders } from './helpers'

const MB = 1024 * 1024
const app = testApp()
const pdf = sampleFile('pdf')
const newFiles = trackNewFiles()

function postResume(headers: Partial<AuthHeaders>) {
  return request(app).post('/api/v1/candidates/me/resume').set(headers)
}

function sendResume(headers: AuthHeaders, buffer = pdf, filename = 'cv.pdf') {
  return postResume(headers).attach('file', buffer, filename)
}

function getResumes(headers: Partial<AuthHeaders>) {
  return request(app).get('/api/v1/candidates/me/resumes').set(headers)
}

async function listResumes(headers: AuthHeaders): Promise<Resume[]> {
  const res = await getResumes(headers)
  expect(res.status).toBe(200)
  expect(z.array(ResumeSchema).parse(res.body)).toEqual(res.body)
  return res.body
}

function getFile(id: string, headers: Partial<AuthHeaders> = {}) {
  return request(app).get(`/api/v1/files/${id}`).set(headers)
}

// Falla al insertar la versión nueva, cuando la anterior ya dejó de estar vigente.
async function withoutNewCurrentResumes<T>(run: () => Promise<T>): Promise<T> {
  await testPrisma.$executeRaw`
    ALTER TABLE resumes ADD CONSTRAINT test_no_current CHECK (NOT is_current) NOT VALID`
  try {
    return await run()
  } finally {
    await testPrisma.$executeRaw`ALTER TABLE resumes DROP CONSTRAINT test_no_current`
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /candidates/me/resume', () => {
  it('guarda el CV como vigente y su dueño lo descarga', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await sendResume(headers, pdf, 'Currículum Ñandú.pdf')
    expect(res.status).toBe(201)
    expect(ResumeSchema.parse(res.body)).toEqual(res.body)
    expect(res.body).toMatchObject({
      originalName: 'Currículum Ñandú.pdf',
      size: pdf.length,
      isCurrent: true,
    })
    expect(await listResumes(headers)).toEqual([res.body])
    const file = await getFile(res.body.fileId, headers).responseType('blob')
    expect(file.status).toBe(200)
    expect(file.body).toEqual(pdf)
  })

  it('otro usuario que pide el CV recibe 403, y sin sesión da 401', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const { fileId } = (await sendResume(headers)).body
    for (const role of ['CANDIDATE', 'EMPLOYER'] as const) {
      const res = await getFile(fileId, (await loginAs(role)).headers)
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    }
    expect((await getFile(fileId)).status).toBe(401)
  })

  it('dos subidas seguidas dejan vigente solo la última, y ambas se descargan', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const first = (await sendResume(headers, pdf, 'primero.pdf')).body
    const second = (await sendResume(headers, pdf, 'segundo.pdf')).body
    expect(await listResumes(headers)).toEqual([second, { ...first, isCurrent: false }])
    for (const { fileId } of [first, second]) {
      expect((await getFile(fileId, headers)).status).toBe(200)
    }
  })

  it('dos subidas a la vez dejan un solo CV vigente, y todas las versiones se descargan', async () => {
    const { headers } = await loginAs('CANDIDATE')
    await sendResume(headers)
    const results = await raceOnProfiles([sendResume(headers), sendResume(headers)])
    expect(results.map((res) => res.status)).toEqual([201, 201])
    const resumes = await listResumes(headers)
    expect(resumes.map((resume) => resume.isCurrent)).toEqual([true, false, false])
    for (const { fileId } of resumes) {
      expect((await getFile(fileId, headers)).status).toBe(200)
    }
  })

  it('no cambia el CV vigente de otro candidato', async () => {
    const other = await loginAs('CANDIDATE')
    const resume = (await sendResume(other.headers)).body
    await sendResume((await loginAs('CANDIDATE')).headers)
    expect(await listResumes(other.headers)).toEqual([resume])
  })

  it('si el cambio falla en la base, sigue el CV anterior y no sobra el nuevo', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const previous = (await sendResume(headers)).body
    const stored = await newFiles()
    const res = await withoutNewCurrentResumes(async () => sendResume(headers))
    expect(res.status).toBe(500)
    expect(res.body.error.code).toBe('INTERNAL')
    expect(await listResumes(headers)).toEqual([previous])
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(1)
    expect(await newFiles()).toEqual(stored)
  })

  it('si la conexión se corta después de confirmar, el CV nuevo no pierde su archivo', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const transaction = prisma.$transaction.bind(prisma)
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (run) => {
      await transaction(run)
      throw new Error('conexión cortada')
    })
    expect((await sendResume(headers)).status).toBe(500)
    const [resume] = await listResumes(headers)
    expect(resume).toMatchObject({ isCurrent: true })
    expect((await getFile(resume!.fileId, headers)).status).toBe(200)
  })

  it('sin perfil da 404 y no guarda el archivo', async () => {
    const { userId, headers } = await loginWithoutProfile()
    const res = await sendResume(headers)
    expect(res.status).toBe(404)
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Completa tu perfil.' })
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await newFiles()).toEqual([])
  })

  it('un nombre con un carácter nulo no da error: se guarda sin él', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await postResume(headers)
      .type('multipart/form-data; boundary=x')
      .send(
        `--x\r\nContent-Disposition: form-data; name="file"; filename*=UTF-8''cv%00.pdf\r\n` +
          `Content-Type: application/pdf\r\n\r\n${pdf.toString()}\r\n--x--\r\n`,
      )
    expect(res.status).toBe(201)
    expect(res.body.originalName).toBe('cv.pdf')
  })

  it('un PDF de 6 MB da 413', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await sendResume(headers, sampleFile('pdf', 6 * MB))
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('FILE_TOO_LARGE')
    expect(await listResumes(headers)).toEqual([])
  })

  it('un PNG renombrado a .pdf da 415', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await sendResume(headers, sampleFile('png'), 'cv.pdf')
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
    expect(await listResumes(headers)).toEqual([])
  })

  it('sin archivo da 400', async () => {
    const { headers } = await loginAs('CANDIDATE')
    const res = await postResume(headers)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('GET /candidates/me/resumes', () => {
  it('sin CV, o sin perfil, da una lista vacía', async () => {
    expect(await listResumes((await loginAs('CANDIDATE')).headers)).toEqual([])
    expect(await listResumes((await loginWithoutProfile()).headers)).toEqual([])
  })
})

describe('permisos', () => {
  it.each([
    ['POST /resume', postResume],
    ['GET /resumes', getResumes],
  ])('%s: sin sesión da 401 y un empleador recibe 403', async (_endpoint, send) => {
    const anonymous = await send({})
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHENTICATED')
    const employer = await send((await loginAs('EMPLOYER')).headers)
    expect(employer.status).toBe(403)
    expect(employer.body.error.code).toBe('FORBIDDEN')
  })
})
