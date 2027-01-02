import type { Page, Request } from '@playwright/test'
import { SEED_CANDIDATE, SEED_PASSWORD } from '../support/auth'
import { appLog, inputState } from './phone'

// The log of the job can be read by anyone who sees the repo, and the artifacts only by hand. So this
// goes to the log, without bodies, headers, passwords or tokens.

const requests = new Map<Request, string>()
const errors: string[] = []

export function watchPage(page: Page) {
  page.on('request', (request) => requests.set(request, 'sin respuesta'))
  page.on('response', (response) => requests.set(response.request(), `${response.status()}`))
  page.on('requestfailed', (request) =>
    requests.set(request, `falló: ${request.failure()?.errorText ?? 'sin motivo'}`),
  )
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`))
}

export async function printReport(page: Page | undefined, title: string) {
  const sections: [string, string][] = page
    ? [
        ['Página', await ask(page.evaluate(describePage))],
        ['Almacenamiento seguro', await ask(page.evaluate(probeSecureStorage))],
      ]
    : [['Página', 'La app no llegó a abrirse']]
  sections.push(
    ['Teléfono', inputState()],
    ['Peticiones', describeRequests()],
    ['Errores de la página', errors.join('\n')],
    ['logcat', appLog().slice(-80).join('\n')],
  )
  const text = sections.map(([name, body]) => `--- ${name}\n${redact(body) || '(nada)'}`)
  console.log([`===== Falló «${title}»`, ...text, '====='].join('\n'))
}

// All the ones of the API, because a login that never left and one without an answer look the same on
// the screen. Of the files of the app, only the ones that failed.
function describeRequests() {
  return [...requests]
    .map(([request, result]) => ({ url: new URL(request.url()), request, result }))
    .filter(({ url, result }) => url.pathname.startsWith('/api/') || !/^[23]/.test(result))
    .map(({ url, request, result }) => `${request.method()} ${url.pathname}: ${result}`)
    .slice(-40)
    .join('\n')
}

// A page that no longer answers must not hang the report.
async function ask(question: Promise<string>): Promise<string> {
  const silence = new Promise<string>((resolve) => {
    setTimeout(() => resolve('no contesta'), 10_000)
  })
  return Promise.race([question, silence]).catch((error: unknown) => `no se pudo leer: ${error}`)
}

function describePage(): string {
  // Whether they have something, never what.
  const fields = [...document.querySelectorAll<HTMLInputElement>('input, textarea')].map(
    ({ type, value }) => `${type} ${value ? 'lleno' : 'vacío'}`,
  )
  return [
    location.pathname + location.search,
    navigator.userAgent,
    `Foco: ${document.activeElement?.tagName}. Campos: ${fields.join(', ') || 'ninguno'}`,
    document.body.innerText.replace(/\n+/g, '\n').slice(0, 1500),
  ].join('\n')
}

// Signing in waits for the plugin, so this tells whether it is the one that does not answer.
async function probeSecureStorage(): Promise<string> {
  const { Capacitor } = window as Window & {
    Capacitor?: {
      nativePromise(plugin: string, method: string, options: object): Promise<{ keys: string[] }>
    }
  }
  if (!Capacitor) return 'no está el puente de Capacitor'
  try {
    const { keys } = await Capacitor.nativePromise('SecureStorage', 'internalGetPrefixedKeys', {
      prefix: 'capacitor-storage_',
    })
    return `contesta, con ${keys.length} datos guardados`
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string }
    return `rechaza: ${code} ${message}`
  }
}

export function redact(text: string): string {
  return (
    text
      .replaceAll(SEED_PASSWORD, '***')
      .replaceAll(SEED_CANDIDATE, '***')
      // Tokens are long and have digits, unlike the names of the exceptions.
      .replace(/[\w-]{24,}/g, (word) => (/\d/.test(word) ? '***' : word))
      .replace(/\?[^\s"')]+/g, '?***')
  )
}
