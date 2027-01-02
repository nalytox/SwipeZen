import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import type { FileKind, Role } from '@swipzen/shared/common'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../../src/lib/logger'
import { saveUpload, storage } from '../../src/storage'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createCandidate, createEmployer, sampleFile } from '../helpers/factories'

const app = testApp()
const pdf = sampleFile('pdf')
const png = sampleFile('png')

function get(id: string, headers: { Authorization?: string } = {}) {
  return request(app).get(`/api/v1/files/${id}`).set(headers)
}

function save(kind: FileKind, ownerUserId: string, originalName = 'archivo') {
  const content =
    kind === 'CV' ? { buffer: pdf, mime: 'application/pdf' } : { buffer: png, mime: 'image/png' }
  return saveUpload({ ownerUserId, kind, originalName, ...content })
}

describe('GET /files/:id', () => {
  it.each<FileKind>(['LOGO', 'COMPANY_IMAGE', 'JOB_IMAGE'])(
    '%s se ve sin sesión y desde la web, que está en otro origen',
    async (kind) => {
      const { userId } = await createEmployer()
      const { id } = await save(kind, userId)
      const res = await get(id)
      expect(res.status).toBe(200)
      expect(res.body).toEqual(png)
      expect(res.headers).toMatchObject({
        'content-type': 'image/png',
        'content-length': String(png.length),
        'content-disposition': 'inline',
        'cross-origin-resource-policy': 'cross-origin',
      })
    },
  )

  it('el dueño descarga su CV con el nombre original y sin dejarlo en caché', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const { id } = await save('CV', userId, 'Currículum Ñandú.pdf')
    const res = await get(id, headers).responseType('blob')
    expect(res.status).toBe(200)
    expect(res.body).toEqual(pdf)
    expect(res.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-length': String(pdf.length),
      'cache-control': 'private, no-store',
      'cross-origin-resource-policy': 'same-origin',
    })
    const disposition = res.headers['content-disposition']
    expect(disposition).toMatch(/^attachment;/)
    expect(disposition).toContain("filename*=UTF-8''Curr%C3%ADculum%20%C3%91and%C3%BA.pdf")
  })

  it('un CV sale como PDF aunque su nombre termine en .html', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const { id } = await save('CV', userId, 'cv.html')
    const res = await get(id, headers)
    expect(res.headers['content-type']).toBe('application/pdf')
  })

  it('el dueño ve su foto sin dejarla en caché', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const { id } = await save('PHOTO', userId)
    const res = await get(id, headers)
    expect(res.status).toBe(200)
    expect(res.body).toEqual(png)
    expect(res.headers).toMatchObject({
      'content-disposition': 'inline',
      'cache-control': 'private, no-store',
    })
  })

  it.each<FileKind>(['CV', 'PHOTO'])('%s sin sesión da 401', async (kind) => {
    const { userId } = await createCandidate()
    const { id } = await save(kind, userId)
    const res = await get(id)
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('UNAUTHENTICATED')
  })

  it.each<[FileKind, Role]>([
    ['CV', 'CANDIDATE'],
    ['CV', 'EMPLOYER'],
    ['PHOTO', 'CANDIDATE'],
    ['PHOTO', 'EMPLOYER'],
  ])('%s pedido por otro %s da 403', async (kind, role) => {
    const { userId } = await createCandidate()
    const { id } = await save(kind, userId)
    const { headers } = await loginAs(role)
    const res = await get(id, headers)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('FORBIDDEN')
  })

  it.each([
    ['que no existe', randomUUID()],
    ['mal formado', '123'],
  ])('un id %s da 404', async (_case, id) => {
    const res = await get(id)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it('un CV que ya no está en disco da 404 en JSON, no como descarga', async () => {
    const { userId, headers } = await loginAs('CANDIDATE')
    const { id, storageKey } = await save('CV', userId)
    await storage.delete(storageKey)
    const res = await get(id, headers)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.headers['content-disposition']).toBeUndefined()
  })
})

describe('una descarga que se corta', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function saveLogoServedBy(stream: Readable): Promise<string> {
    vi.spyOn(storage, 'getStream').mockResolvedValue(stream)
    const { userId } = await createEmployer()
    const { id } = await save('LOGO', userId)
    return id
  }

  it('si el cliente cancela, cierra el archivo y no lo registra como error', async () => {
    const error = vi.spyOn(logger, 'error')
    const stalled = new Readable({ read() {} })
    stalled.push(png.subarray(0, 10))
    const id = await saveLogoServedBy(stalled)
    await expect(get(id).timeout(100)).rejects.toThrow('Timeout')
    await vi.waitFor(() => expect(stalled.destroyed).toBe(true))
    await setImmediate()
    expect(error).not.toHaveBeenCalled()
  })

  it('si el cliente cancela antes de que llegue el archivo, lo cierra sin registrar error', async () => {
    const error = vi.spyOn(logger, 'error')
    const late = new Readable({ read() {} })
    const id = await saveLogoServedBy(late)
    const asked = new Promise<(stream: Readable) => void>((ask) => {
      vi.mocked(storage.getStream).mockImplementation(() => new Promise(ask))
    })
    const server = app.listen(0)
    const closed = new Promise((resolve) => {
      server.once('request', (_req, res) => res.once('close', resolve))
    })
    const download = request(server).get(`/api/v1/files/${id}`)
    const result = download.then(
      () => 'terminó',
      () => 'cancelada',
    )
    const deliver = await asked
    download.abort()
    await closed
    deliver(late)
    await vi.waitFor(() => expect(late.destroyed).toBe(true))
    await setImmediate()
    expect(error).not.toHaveBeenCalled()
    expect(await result).toBe('cancelada')
    server.close()
  })

  it('si falla la lectura, corta la conexión y registra el error', async () => {
    const error = vi.spyOn(logger, 'error')
    const failure = new Error('disco dañado')
    const broken = new Readable({ read: () => broken.destroy(failure) })
    const id = await saveLogoServedBy(broken)
    await expect(get(id)).rejects.toThrow()
    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ err: failure })),
    )
  })
})
