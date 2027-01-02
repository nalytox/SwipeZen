import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { FILE_KINDS, type FileKind } from '@swipzen/shared/common'
import request, { type Test } from 'supertest'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { upload } from '../../src/middleware/upload'
import { cleanImage } from '../../src/storage/cleanImage'
import { miniApp } from '../helpers/app'
import { sampleFile } from '../helpers/factories'

const MB = 1024 * 1024

const app = miniApp((app) => {
  // En las rutas reales lo deja requireRole. Cada pedido es de otra cuenta, salvo que la nombre.
  app.use((req, _res, next) => {
    req.user = { id: req.get('X-Account') ?? randomUUID(), role: 'CANDIDATE' }
    next()
  })
  for (const kind of FILE_KINDS) {
    app.post(`/${kind}`, ...upload(kind), (req, res) => {
      const { originalname, mimetype, size } = req.file!
      res.json({ originalname, mimetype, size })
    })
  }
})

function send(kind: FileKind, buffer: Buffer, filename: string): Test {
  return request(app).post(`/${kind}`).attach('file', buffer, filename)
}

describe('upload de CV', () => {
  it('un PDF de 5 MB exactos pasa', async () => {
    const res = await send('CV', sampleFile('pdf', 5 * MB), 'cv.pdf')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      originalname: 'cv.pdf',
      mimetype: 'application/pdf',
      size: 5 * MB,
    })
  })

  it('con un byte más da 413', async () => {
    const res = await send('CV', sampleFile('pdf', 5 * MB + 1), 'cv.pdf')
    expect(res.status).toBe(413)
    expect(res.body).toEqual({ error: { code: 'FILE_TOO_LARGE', message: expect.any(String) } })
  })

  it.each(['jpeg', 'png', 'webp'] as const)('un %s llamado cv.pdf da 415', async (type) => {
    const res = await send('CV', sampleFile(type), 'cv.pdf')
    expect(res.status).toBe(415)
    expect(res.body).toEqual({
      error: { code: 'UNSUPPORTED_FILE_TYPE', message: expect.any(String) },
    })
  })
})

describe.each<FileKind>(['PHOTO', 'LOGO', 'COMPANY_IMAGE', 'JOB_IMAGE'])('upload de %s', (kind) => {
  it.each([
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['webp', 'image/webp'],
  ] as const)('un %s pasa y queda con su tipo real, no el declarado', async (type, mimetype) => {
    const res = await send(kind, sampleFile(type), 'imagen.txt')
    expect(res.status).toBe(200)
    expect(res.body.mimetype).toBe(mimetype)
  })

  it('pasa limpia, con su tamaño nuevo', async () => {
    const photo = await sharp(sampleFile('jpeg')).withMetadata({ orientation: 6 }).toBuffer()
    const res = await send(kind, photo, 'foto.jpg')
    expect(res.body.size).toBe((await cleanImage(photo)).length)
    expect(res.body.size).toBeLessThan(photo.length)
  })

  it('una imagen dañada da 400 y dice qué pasó', async () => {
    const res = await send(kind, sampleFile('png').subarray(0, 40), 'imagen.png')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'No pudimos abrir la imagen. Prueba con otra.',
      },
    })
  })

  it('una imagen de 3 MB exactos pasa', async () => {
    const res = await send(kind, sampleFile('png', 3 * MB), 'imagen.png')
    expect(res.status).toBe(200)
  })

  it('con un byte más da 413', async () => {
    const res = await send(kind, sampleFile('png', 3 * MB + 1), 'imagen.png')
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('FILE_TOO_LARGE')
  })

  it('un PDF llamado imagen.png da 415', async () => {
    const res = await send(kind, sampleFile('pdf'), 'imagen.png')
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE')
  })
})

describe('límite de subidas por cuenta', () => {
  function tryUpload(account: string, kind: FileKind) {
    return request(app).post(`/${kind}`).set('X-Account', account)
  }

  it('la número 31 en 15 minutos da 429, sumando todos los tipos, y otra cuenta sigue', async () => {
    const account = randomUUID()
    for (let count = 0; count < 30; count++) {
      const kind = FILE_KINDS[count % FILE_KINDS.length]!
      expect((await tryUpload(account, kind)).status).toBe(400)
    }
    const res = await tryUpload(account, 'CV')
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } })
    expect((await tryUpload(randomUUID(), 'CV')).status).toBe(400)
  })
})

describe('subidas a la vez de una cuenta', () => {
  const pdf = sampleFile('pdf')
  const tryUpload = (account: string) =>
    request(app).post('/CV').set('X-Account', account).attach('file', pdf, 'cv.pdf')

  it('con 3 a medias, otra da 429, y al cortarse una vuelve a pasar', async () => {
    const account = randomUUID()
    const server = app.listen(0)
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo
    const halfway = Array.from({ length: 3 }, () => {
      const upload = httpRequest({
        port,
        method: 'POST',
        path: '/CV',
        headers: {
          'X-Account': account,
          'Content-Type': 'multipart/form-data; boundary=x',
          'Content-Length': 5 * MB,
        },
      })
      upload.on('error', () => {})
      // Falta el resto, como con una conexión lenta.
      upload.write('--x\r\nContent-Disposition: form-data; name="file"; filename="cv.pdf"\r\n\r\n')
      return upload
    })

    try {
      await vi.waitFor(async () => expect((await tryUpload(account)).status).toBe(429))
      expect((await tryUpload(randomUUID())).status).toBe(200)
      halfway[0]!.destroy()
      await vi.waitFor(async () => expect((await tryUpload(account)).status).toBe(200))
    } finally {
      for (const upload of halfway) upload.destroy()
      server.close()
    }
  })
})

describe('upload', () => {
  const pdf = sampleFile('pdf')

  it('conserva las tildes y la ñ del nombre', async () => {
    const res = await send('CV', pdf, 'Currículum Ñandú.pdf')
    expect(res.body.originalname).toBe('Currículum Ñandú.pdf')
  })

  it.each<[string, (test: Test) => Test]>([
    ['sin cuerpo', (test) => test],
    ['con el archivo en otro campo', (test) => test.attach('cv', pdf, 'cv.pdf')],
    ['con dos archivos', (test) => test.attach('file', pdf, 'a.pdf').attach('file', pdf, 'b.pdf')],
    ['con un campo de texto', (test) => test.attach('file', pdf, 'cv.pdf').field('nota', 'hola')],
    ['con un multipart sin boundary', (test) => test.type('multipart/form-data').send('hola')],
    [
      'con un multipart cortado',
      (test) => test.type('multipart/form-data; boundary=x').send('--x'),
    ],
  ])('%s da 400', async (_case, fill) => {
    const res = await fill(request(app).post('/CV'))
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: expect.any(String) } })
  })
})
