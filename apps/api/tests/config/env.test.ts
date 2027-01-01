import { readFileSync } from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { describe, expect, it, vi } from 'vitest'
import { parseEnv } from '../../src/config/env'

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/swipzen',
  WEB_ORIGIN: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  MAIL_TRANSPORT: 'memory',
}

describe('parseEnv', () => {
  it('usa los valores por defecto de lo opcional', () => {
    expect(parseEnv(valid)).toEqual({
      nodeEnv: 'development',
      port: 3000,
      databaseUrl: 'postgresql://u:p@localhost:5432/swipzen',
      webOrigins: ['http://localhost:5173'],
      jwtAccessSecret: 'x'.repeat(32),
      storageDir: path.resolve(import.meta.dirname, '../../storage'),
      mail: { transport: 'memory' },
      authRateLimit: 10,
      trustProxyHops: 0,
    })
  })

  it('sin JWT_ACCESS_SECRET lanza y nombra la variable', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: undefined })).toThrow(/JWT_ACCESS_SECRET/)
  })

  it('un secreto corto lanza sin mostrar su valor', () => {
    const parse = () => parseEnv({ ...valid, JWT_ACCESS_SECRET: 'secreto-corto' })
    expect(parse).toThrow(/JWT_ACCESS_SECRET/)
    expect(parse).not.toThrow(/secreto-corto/)
  })

  it('MAIL_TRANSPORT=smtp sin SMTP_HOST lanza', () => {
    const smtp = { MAIL_TRANSPORT: 'smtp', SMTP_PORT: '1025', MAIL_FROM: 'no-reply@swipzen.local' }
    expect(() => parseEnv({ ...valid, ...smtp })).toThrow(/SMTP_HOST/)
  })

  it('MAIL_TRANSPORT=smtp completo trae host, puerto y remitente', () => {
    const smtp = {
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      MAIL_FROM: 'no-reply@swipzen.local',
    }
    expect(parseEnv({ ...valid, ...smtp }).mail).toEqual({
      transport: 'smtp',
      host: 'localhost',
      port: 1025,
      from: 'no-reply@swipzen.local',
    })
  })

  describe('usuario y clave del SMTP', () => {
    const smtp = {
      ...valid,
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      MAIL_FROM: 'no-reply@swipzen.local',
    }

    it('los dos juntos llegan a la configuración', () => {
      const mail = parseEnv({ ...smtp, SMTP_USER: 'usuario', SMTP_PASSWORD: 'clave' }).mail
      expect(mail).toMatchObject({ auth: { user: 'usuario', pass: 'clave' } })
    })

    it.each([
      ['SMTP_USER', 'SMTP_PASSWORD'],
      ['SMTP_PASSWORD', 'SMTP_USER'],
    ])('con solo %s lanza y nombra %s, sin mostrar el valor', (present, missing) => {
      const parse = () => parseEnv({ ...smtp, [present]: 'valor-privado' })
      expect(parse).toThrow(new RegExp(missing))
      expect(parse).not.toThrow(/valor-privado/)
    })
  })

  describe('TRUST_PROXY_HOPS', () => {
    it('acepta cuántos proxies hay delante', () => {
      expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '2' }).trustProxyHops).toBe(2)
    })

    // Con true, Express creería cualquier X-Forwarded-For y el límite por IP se podría saltar.
    it.each(['true', '-1', '1.5'])('no acepta "%s"', (value) => {
      expect(() => parseEnv({ ...valid, TRUST_PROXY_HOPS: value })).toThrow(/TRUST_PROXY_HOPS/)
    })
  })

  it('WEB_DIST_DIR es relativa a apps/api', () => {
    expect(parseEnv({ ...valid, WEB_DIST_DIR: '../web/dist' }).webDistDir).toBe(
      path.resolve(import.meta.dirname, '../../../web/dist'),
    )
  })

  describe('STORAGE_PROVIDER', () => {
    const s3 = {
      ...valid,
      STORAGE_PROVIDER: 's3',
      S3_ENDPOINT: 'https://s3.example.com',
      S3_REGION: 'auto',
      S3_BUCKET: 'archivos',
      S3_ACCESS_KEY_ID: 'id-de-prueba',
      S3_SECRET_ACCESS_KEY: 'secreto-de-prueba',
    }

    it('s3 completo trae sus datos', () => {
      expect(parseEnv(s3).s3).toEqual({
        endpoint: 'https://s3.example.com',
        region: 'auto',
        bucket: 'archivos',
        accessKeyId: 'id-de-prueba',
        secretAccessKey: 'secreto-de-prueba',
      })
    })

    it.each(['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'])(
      's3 sin %s lanza y la nombra, sin mostrar el secreto',
      (name) => {
        const parse = () => parseEnv({ ...s3, [name]: undefined })
        expect(parse).toThrow(new RegExp(name))
        expect(parse).not.toThrow(/secreto-de-prueba/)
      },
    )

    it('con local no pide las variables de S3 ni las usa', () => {
      expect(parseEnv({ ...valid, STORAGE_PROVIDER: 'local', S3_BUCKET: '' }).s3).toBeUndefined()
    })

    it('uno desconocido lanza', () => {
      expect(() => parseEnv({ ...valid, STORAGE_PROVIDER: 'ftp' })).toThrow(/STORAGE_PROVIDER/)
    })

    it('elegir s3 impide partir mientras no exista, en vez de guardar en el disco', async () => {
      vi.resetModules()
      for (const [name, value] of Object.entries(s3)) vi.stubEnv(name, value)
      await expect(import('../../src/config/env')).rejects.toThrow(/STORAGE_PROVIDER=s3/)
      vi.unstubAllEnvs()
    })
  })

  it('WEB_ORIGIN acepta varios separados por coma y los deja como origin', () => {
    const WEB_ORIGIN = 'http://localhost:5173/, https://localhost'
    expect(parseEnv({ ...valid, WEB_ORIGIN }).webOrigins).toEqual([
      'http://localhost:5173',
      'https://localhost',
    ])
  })

  // Su origin sería 'null', y ese es el Origin que manda un iframe aislado desde cualquier sitio.
  it('un WEB_ORIGIN sin http lanza', () => {
    expect(() => parseEnv({ ...valid, WEB_ORIGIN: 'localhost:5173' })).toThrow(/WEB_ORIGIN/)
  })

  describe('.env.example', () => {
    const file = path.resolve(import.meta.dirname, '../../../../.env.example')
    const example = dotenv.parse(readFileSync(file))

    it('sirve tal cual en desarrollo', () => {
      expect(() => parseEnv(example)).not.toThrow()
    })

    it('su secreto es público, así que en producción lanza', () => {
      expect(() => parseEnv({ ...example, NODE_ENV: 'production' })).toThrow(/JWT_ACCESS_SECRET/)
    })
  })
})
