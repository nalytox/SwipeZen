import { Readable } from 'node:stream'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { z } from 'zod'
import type { S3Config } from '../config/env'
import { AppError } from '../lib/errors'
import type { StorageProvider } from './StorageProvider'

const MAX_CONNECTIONS = 500

export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client
  private readonly bucket: string

  constructor(
    { endpoint, region, bucket, accessKeyId, secretAccessKey }: S3Config,
    // Más plazo a mitad de una descarga: una conexión lenta de quien baja el archivo también la frena.
    { response, idle } = { response: 10_000, idle: 30_000 },
  ) {
    this.bucket = bucket
    this.client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      // Con el bucket en la ruta sirve cualquier servicio, también uno local sin subdominios.
      forcePathStyle: true,
      // Los checksums que agrega por defecto son de AWS, y otros servicios los rechazan.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      // El cliente no trae plazos: un S3 que no responde dejaría colgada la petición.
      requestHandler: {
        // El tope por defecto es 50: con 50 descargas lentas, nadie más podría subir ni bajar nada.
        // Sin tope, muchas llenan la memoria: cada una en pausa retiene unos 300 KB.
        httpAgent: { maxSockets: MAX_CONNECTIONS },
        httpsAgent: { maxSockets: MAX_CONNECTIONS },
        connectionTimeout: 3000,
        requestTimeout: response,
        throwOnRequestTimeout: true,
        socketTimeout: idle,
      },
      // Un solo reintento: con más, quien espera la respuesta esperaría un plazo por cada uno.
      maxAttempts: 2,
    })
  }

  // La misma regla que en disco: solo se guarda bajo claves nuestras.
  private target(key: string) {
    return { Bucket: this.bucket, Key: z.uuid().parse(key) }
  }

  async put(key: string, data: Buffer, mime: string): Promise<void> {
    // Sin ACL el objeto queda privado: todo se entrega por la API, que revisa el permiso.
    await this.client.send(
      new PutObjectCommand({ ...this.target(key), Body: data, ContentType: mime }),
    )
  }

  async getStream(key: string): Promise<NodeJS.ReadableStream> {
    try {
      const { Body } = await this.client.send(new GetObjectCommand(this.target(key)))
      if (!(Body instanceof Readable)) throw new Error('S3 respondió sin contenido')
      return Body
    } catch (err) {
      if (err instanceof NoSuchKey) throw new AppError('NOT_FOUND')
      throw err
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand(this.target(key)))
  }
}
