import { once } from 'node:events'
import { createServer, type AddressInfo, type Server } from 'node:net'
import { createInterface } from 'node:readline'
import { inspect } from 'node:util'
import nodemailer from 'nodemailer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../../src/lib/logger'
import { createMailer, outbox } from '../../src/lib/mailer'

const mail = { to: 'ana@example.com', subject: 'Hola', text: 'Un enlace' }

const host = '127.0.0.1'
let server: Server

async function startSmtp({
  rcptReply = '250 OK',
  auth,
}: { rcptReply?: string; auth?: { user: string; pass: string } } = {}) {
  const received: string[] = []
  server = createServer((socket) => {
    let readingMail = false
    socket.write('220 listo\r\n')
    createInterface({ input: socket }).on('line', (line) => {
      received.push(line)
      if (readingMail && line !== '.') return
      readingMail = line === 'DATA'
      if (readingMail) socket.write('354 adelante\r\n')
      else if (line === 'STARTTLS') socket.write('502 no disponible\r\n')
      else socket.write(line.startsWith('RCPT TO') ? `${rcptReply}\r\n` : '250 OK\r\n')
    })
  })
  server.listen(0, host)
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  const from = 'SwipeZen <no-reply@swipzen.local>'
  return { received, mailer: createMailer({ transport: 'smtp', host, port, from, auth }) }
}

describe('createMailer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    outbox.length = 0
    server?.close()
  })

  it('memory deja el correo en outbox', async () => {
    await createMailer({ transport: 'memory' }).send(mail)
    expect(outbox).toEqual([mail])
  })

  it('smtp se conecta al host y puerto configurados y envía con el from configurado', async () => {
    const createTransport = vi.spyOn(nodemailer, 'createTransport')
    const { mailer, received } = await startSmtp()
    // Sin host, nodemailer usa localhost y el correo llegaría igual a este servidor.
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host }))
    await mailer.send(mail)
    expect(received).toEqual(
      expect.arrayContaining([
        'MAIL FROM:<no-reply@swipzen.local>',
        'RCPT TO:<ana@example.com>',
        'From: SwipeZen <no-reply@swipzen.local>',
        'To: ana@example.com',
        'Subject: Hola',
        'Un enlace',
      ]),
    )
    expect(outbox).toEqual([])
  })

  it('con usuario y clave, no los manda si el servidor no ofrece una conexión cifrada', async () => {
    const auth = { user: 'usuario', pass: 'clave' }
    const { mailer, received } = await startSmtp({ auth })
    await expect(mailer.send(mail)).rejects.toMatchObject({ code: 'ETLS' })
    expect(received).toContain('STARTTLS')
    expect(received.filter((line) => line.startsWith('AUTH'))).toEqual([])
  })

  it.each([
    [465, true],
    [587, false],
  ])('en el puerto %i, secure es %s y van el usuario y la clave', (port, secure) => {
    const createTransport = vi.spyOn(nodemailer, 'createTransport')
    const auth = { user: 'usuario', pass: 'clave' }
    createMailer({ transport: 'smtp', host, port, from: 'no-reply@swipzen.local', auth })
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port, secure, auth }))
  })

  it('si el servidor rechaza el correo, el error dice por qué sin mostrar el email', async () => {
    const { mailer } = await startSmtp({
      rcptReply: '550 5.1.1 <ana@example.com>: Recipient address rejected',
    })
    const err: unknown = await mailer.send(mail).catch((error: unknown) => error)
    expect(err).toBeInstanceOf(Error)
    expect(err).toMatchObject({ code: 'EENVELOPE', responseCode: 550 })
    expect(inspect(err, { depth: Infinity, showHidden: true })).not.toContain('ana@example.com')

    const lines: string[] = []
    const logger = createLogger({ destination: { write: (line) => void lines.push(line) } })
    logger.error({ err }, 'contexto')
    const logged = JSON.parse(lines[0]!).err
    expect(logged.code).toBe('EENVELOPE')
    expect(logged.message).toContain('550')
  })
})
