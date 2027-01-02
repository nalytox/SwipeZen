import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app'
import { logger } from '../src/lib/logger'
import { testApp } from './helpers/app'

const HASHED = '/assets/index-abc123.js'
const INDEX = '<!doctype html><title>SwipeZen</title>'

let dist: string

beforeAll(() => {
  dist = mkdtempSync(path.join(tmpdir(), 'swipzen-web-'))
  mkdirSync(path.join(dist, 'assets'))
  writeFileSync(path.join(dist, 'index.html'), INDEX)
  writeFileSync(path.join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  writeFileSync(path.join(dist, HASHED), 'export {}')
})

afterAll(() => rmSync(dist, { recursive: true, force: true }))

const webApp = () => createApp({ webDistDir: dist })

describe('web compilada', () => {
  it.each(['/', '/candidato/ofertas/123?sueldo=1', '/recuperar?token=abc', '/candidato/100%'])(
    '%s entrega index.html, que siempre se vuelve a pedir',
    async (url) => {
      const res = await request(webApp()).get(url)
      expect(res.status).toBe(200)
      expect(res.text).toBe(INDEX)
      expect(res.headers['content-type']).toContain('text/html')
      expect(res.headers['cache-control']).toBe('no-cache')
    },
  )

  it('un archivo con hash queda guardado un año', async () => {
    const res = await request(webApp()).get(HASHED)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('javascript')
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable')
  })

  it('un archivo sin hash no queda guardado', async () => {
    const res = await request(webApp()).get('/favicon.svg')
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('public, max-age=0')
  })

  it.each([
    '/api',
    '/api/v1/nada',
    '/API/v1/nada',
    '/api/v2/jobs',
    '/assets/index-viejo.js',
    '/assets/',
    '/assets',
  ])('%s da 404 con el formato de C-02 y no index.html', async (url) => {
    const res = await request(webApp()).get(url)
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.headers['cache-control']).toBeUndefined()
  })

  it.each([
    ['/candidato', { Range: 'bytes=99999-' }],
    [HASHED, { Range: 'bytes=99999-' }],
    ['/candidato', { 'If-Match': '"otra-version"' }],
    [HASHED, { 'If-Match': '"otra-version"' }],
  ])('%s con %o da 400 y no hereda las cabeceras del archivo', async (url, headers) => {
    const logged = vi.spyOn(logger, 'error')
    const res = await request(webApp()).get(url).set(headers)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: expect.any(String) } })
    expect(res.headers['cache-control']).toBeUndefined()
    expect(res.headers['content-range']).toBeUndefined()
    expect(logged).not.toHaveBeenCalled()
  })

  it('un Range que sí se puede cumplir da 206', async () => {
    const res = await request(webApp()).get(HASHED).set('Range', 'bytes=0-5')
    expect(res.status).toBe(206)
    expect(res.headers['content-range']).toBe('bytes 0-5/9')
  })

  it.each(['/api/v1/files/100%', '/assets/100%'])(
    '%s, aunque no se pueda leer, no entrega index.html',
    async (url) => {
      const res = await request(webApp()).get(url)
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.headers['content-type']).toContain('application/json')
    },
  )

  it('un POST a una pantalla da 404', async () => {
    expect((await request(webApp()).post('/candidato')).status).toBe(404)
  })

  it('no entrega archivos de afuera de la carpeta', async () => {
    const res = await request(webApp()).get('/assets/..%2f..%2f..%2fetc%2fpasswd')
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.text).not.toContain('root:')
  })

  it('sin la carpeta, como en desarrollo, la API no entrega la web', async () => {
    expect((await request(testApp()).get('/')).status).toBe(404)
  })
})

describe('Content-Security-Policy', () => {
  it('permite mostrar la foto, que llega como blob:, y no abre los scripts', async () => {
    const res = await request(webApp()).get('/')
    const directives = String(res.headers['content-security-policy']).split(';')
    expect(directives).toContain("img-src 'self' data: blob:")
    expect(directives).toContain("script-src 'self'")
    expect(directives).toContain('upgrade-insecure-requests')
  })
})

describe('límite por IP detrás de un proxy', () => {
  // La última IP de la cabecera la escribe el proxy; las anteriores las pudo inventar el cliente.
  function login(app: ReturnType<typeof createApp>, forwardedFor: string) {
    return request(app).post('/api/v1/auth/login').set('X-Forwarded-For', forwardedFor).send({})
  }

  it('con un proxy, cada persona tiene su propio límite', async () => {
    const app = createApp({ authRateLimit: 1, trustProxyHops: 1 })
    expect((await login(app, '203.0.113.1')).status).toBe(400)
    expect((await login(app, '203.0.113.1')).status).toBe(429)
    expect((await login(app, '203.0.113.2')).status).toBe(400)
  })

  it('inventar una IP delante de la que pone el proxy no salta el límite', async () => {
    const app = createApp({ authRateLimit: 1, trustProxyHops: 1 })
    expect((await login(app, '198.51.100.1, 203.0.113.1')).status).toBe(400)
    expect((await login(app, '198.51.100.2, 203.0.113.1')).status).toBe(429)
  })

  it('por defecto no se cree la cabecera', async () => {
    const app = createApp({ authRateLimit: 1 })
    expect((await login(app, '203.0.113.1')).status).toBe(400)
    expect((await login(app, '203.0.113.2')).status).toBe(429)
  })
})
