import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type RequestListener } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { S3Config } from '../../src/config/env'
import { S3StorageProvider } from '../../src/storage/S3StorageProvider'
import { sampleFile } from '../helpers/factories'

const png = sampleFile('png')

const closers: (() => Promise<unknown>)[] = []

async function serve(listener: RequestListener): Promise<S3Config> {
  const server = createServer(listener).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('Sin puerto')
  closers.push(() => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    return closed
  })
  return {
    endpoint: `http://127.0.0.1:${address.port}`,
    region: 'auto',
    bucket: 'archivos',
    accessKeyId: 'id-de-prueba',
    secretAccessKey: 'secreto-de-prueba',
  }
}

type SavedObject = { body: Buffer; headers: NodeJS.Dict<string | string[]> }

// Lo mínimo de S3: el cliente es el de verdad, solo el servicio es simulado.
async function simulatedS3() {
  const objects = new Map<string, SavedObject>()
  const config = await serve(async (req, res) => {
    const path = new URL(req.url ?? '', 'http://s3').pathname
    if (req.method === 'PUT') {
      objects.set(path, { body: await buffer(req), headers: req.headers })
      res.end()
    } else if (req.method === 'DELETE') {
      objects.delete(path)
      res.writeHead(204).end()
    } else {
      const object = objects.get(path)
      if (object) res.end(object.body)
      else res.writeHead(404).end('<Error><Code>NoSuchKey</Code></Error>')
    }
  })
  return { config, objects }
}

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

function behavesLikeStorage(createProvider: () => Promise<S3StorageProvider>) {
  it('lo que guarda se lee igual', async () => {
    const provider = await createProvider()
    const key = randomUUID()
    await provider.put(key, png, 'image/png')
    expect(await buffer(await provider.getStream(key))).toEqual(png)
  })

  it('un archivo de 5 MB se lee completo', async () => {
    const provider = await createProvider()
    const key = randomUUID()
    const cv = sampleFile('pdf', 5 * 1024 * 1024)
    await provider.put(key, cv, 'application/pdf')
    expect((await buffer(await provider.getStream(key))).equals(cv)).toBe(true)
  })

  it('una clave que no existe da NOT_FOUND, igual que en disco', async () => {
    const provider = await createProvider()
    await expect(provider.getStream(randomUUID())).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('un archivo borrado ya no se lee, y borrarlo otra vez no falla', async () => {
    const provider = await createProvider()
    const key = randomUUID()
    await provider.put(key, png, 'image/png')
    await provider.delete(key)
    await expect(provider.getStream(key)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await provider.delete(key)
  })
}

describe('S3StorageProvider con un S3 simulado', () => {
  behavesLikeStorage(async () => new S3StorageProvider((await simulatedS3()).config))

  it('guarda en el bucket con su tipo, y no pide que quede público', async () => {
    const { config, objects } = await simulatedS3()
    const key = randomUUID()
    await new S3StorageProvider(config).put(key, png, 'image/png')
    expect([...objects.keys()]).toEqual([`/archivos/${key}`])
    const { headers } = objects.get(`/archivos/${key}`)!
    expect(headers['content-type']).toBe('image/png')
    expect(Object.keys(headers).filter((name) => /acl|grant/.test(name))).toEqual([])
  })

  it('una clave que no es uuid se rechaza sin llegar a S3', async () => {
    const { config, objects } = await simulatedS3()
    const provider = new S3StorageProvider(config)
    for (const key of ['../otro-bucket/cv', '', 'cv.pdf']) {
      await expect(provider.put(key, png, 'image/png')).rejects.toThrow()
      await expect(provider.getStream(key)).rejects.not.toMatchObject({ code: 'NOT_FOUND' })
      await expect(provider.delete(key)).rejects.toThrow()
    }
    expect(objects.size).toBe(0)
  })

  it.each([
    [404, 'NoSuchBucket'],
    [403, 'AccessDenied'],
  ])('un %i %s es una falla nuestra, no un archivo que falta', async (status, code) => {
    const config = await serve((_req, res) => {
      res.writeHead(status).end(`<Error><Code>${code}</Code></Error>`)
    })
    await expect(new S3StorageProvider(config).getStream(randomUUID())).rejects.toMatchObject({
      name: code,
    })
  })

  it('si S3 no responde, falla en vez de quedar esperando', async () => {
    const provider = new S3StorageProvider(await serve(() => {}), { response: 50, idle: 60_000 })
    await expect(provider.getStream(randomUUID())).rejects.toThrow()
    await expect(provider.put(randomUUID(), png, 'image/png')).rejects.toThrow()
    await expect(provider.delete(randomUUID())).rejects.toThrow()
  })

  it('una descarga que avanza de a poco puede durar más que el plazo de respuesta', async () => {
    const config = await serve(async (_req, res) => {
      res.writeHead(200, { 'Content-Length': 5 })
      for (const byte of '%PDF-') {
        res.write(byte)
        await setTimeout(40)
      }
      res.end()
    })
    const stream = await new S3StorageProvider(config, { response: 100, idle: 5000 }).getStream(
      randomUUID(),
    )
    expect((await buffer(stream)).toString()).toBe('%PDF-')
  })

  it('si S3 se queda a mitad de una descarga, el stream falla', async () => {
    const config = await serve((_req, res) => {
      res.writeHead(200, { 'Content-Length': 1000 }).write('%PDF-')
    })
    const stream = await new S3StorageProvider(config, { response: 60_000, idle: 50 }).getStream(
      randomUUID(),
    )
    await expect(buffer(stream)).rejects.toThrow()
  })

  it('cien descargas lentas no dejan sin S3 a las demás personas', async () => {
    const { config, objects } = await simulatedS3()
    const provider = new S3StorageProvider(config, { response: 1000, idle: 60_000 })
    const key = randomUUID()
    objects.set(`/archivos/${key}`, { body: sampleFile('pdf', 5 * 1024 * 1024), headers: {} })
    // Nadie las lee: quedan abiertas, como con quien descarga por una conexión muy lenta.
    await Promise.all(Array.from({ length: 100 }, () => provider.getStream(key)))
    const other = randomUUID()
    await provider.put(other, png, 'image/png')
    expect(await buffer(await provider.getStream(other))).toEqual(png)
  })

  it('cancelar una descarga cierra la conexión con S3', async () => {
    let closed: Promise<unknown> | undefined
    const config = await serve((_req, res) => {
      closed = once(res, 'close')
      res.writeHead(200, { 'Content-Length': 1000 }).write('%PDF-')
    })
    const stream = await new S3StorageProvider(config).getStream(randomUUID())
    if (!('destroy' in stream) || typeof stream.destroy !== 'function') {
      throw new Error('El stream no se puede cerrar')
    }
    stream.destroy()
    await closed
  })
})

// Por ejemplo, con RustFS en Docker: ver "Archivos en S3" en docs/api/files.md.
const endpoint = process.env.S3_TEST_ENDPOINT

describe.runIf(endpoint)('S3StorageProvider con un S3 de verdad', () => {
  const config: S3Config = {
    endpoint: endpoint ?? '',
    region: 'us-east-1',
    bucket: `swipzen-test-${randomUUID()}`,
    accessKeyId: process.env.S3_TEST_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_TEST_SECRET_ACCESS_KEY ?? '',
  }

  beforeAll(async () => {
    const { region, accessKeyId, secretAccessKey } = config
    const client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    })
    await client.send(new CreateBucketCommand({ Bucket: config.bucket }))
  })

  behavesLikeStorage(async () => new S3StorageProvider(config))

  it('sin firma no se puede leer: no hay URL públicas', async () => {
    const key = randomUUID()
    await new S3StorageProvider(config).put(key, png, 'image/png')
    expect((await fetch(`${endpoint}/${config.bucket}/${key}`)).status).toBe(403)
  })
})
