import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ERROR_MESSAGES } from '@swipzen/shared/common'
import { ApiRequestError, configureAuth, startNewSession } from '../../src/api/client'
import { useUpload } from '../../src/composables/useUpload'

const BASE = 'http://localhost:3000/api/v1'

const TOO_LARGE_MESSAGE = 'El CV puede pesar hasta 5 MB.'
const UNSUPPORTED_MESSAGE = 'Ese tipo de archivo no está permitido. El CV tiene que ser un PDF.'

class FakeXhr {
  static instances: FakeXhr[] = []

  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: FormData | null = null
  withCredentials = false
  status = 0
  responseText = ''
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null

  constructor() {
    FakeXhr.instances.push(this)
  }

  open(method: string, url: string): void {
    this.method = method
    this.url = url
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value
  }

  send(body: FormData): void {
    this.body = body
  }

  progress(loaded: number, total: number): void {
    this.upload.onprogress?.(
      new ProgressEvent('progress', { lengthComputable: true, loaded, total }),
    )
  }

  respond(status: number, body?: unknown): void {
    this.status = status
    this.responseText = body === undefined ? '' : JSON.stringify(body)
    this.onload?.()
  }

  fail(): void {
    this.onerror?.()
  }
}

function lastXhr(): FakeXhr {
  const xhr = FakeXhr.instances.at(-1)
  if (!xhr) throw new Error('No XMLHttpRequest was created')
  return xhr
}

// Lets pending promise callbacks run so a retry can open its new request.
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

function pdf(): File {
  return new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' })
}

beforeEach(() => {
  FakeXhr.instances = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  configureAuth({ getToken: () => 'token-1', refresh: vi.fn(), onAuthFailure: vi.fn() })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useUpload', () => {
  it('sends the file as multipart with credentials and the bearer token', async () => {
    const { upload } = useUpload()
    const file = pdf()

    const pending = upload('/candidates/me/resume', file)
    const xhr = lastXhr()
    xhr.respond(201, { id: 'f1' })

    await expect(pending).resolves.toEqual({ id: 'f1' })
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toBe(`${BASE}/candidates/me/resume`)
    expect(xhr.withCredentials).toBe(true)
    expect(xhr.headers.Authorization).toBe('Bearer token-1')
    expect(xhr.body?.get('file')).toBe(file)
  })

  it('uses a custom field name and omits Authorization without a token', async () => {
    configureAuth({ getToken: () => null, refresh: vi.fn(), onAuthFailure: vi.fn() })
    const { upload } = useUpload()
    const file = pdf()

    const pending = upload('/otra/ruta', file, { field: 'logo' })
    const xhr = lastXhr()
    xhr.respond(200, { ok: true })

    await pending
    expect(xhr.body?.get('logo')).toBe(file)
    expect(xhr.headers.Authorization).toBeUndefined()
  })

  it('reports progress from 0 to 100 and toggles uploading', async () => {
    const { upload, progress, uploading } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    const xhr = lastXhr()
    expect(uploading.value).toBe(true)
    expect(progress.value).toBe(0)

    xhr.progress(50, 200)
    expect(progress.value).toBe(25)
    xhr.progress(200, 200)
    expect(progress.value).toBe(100)

    xhr.respond(201, { id: 'f1' })
    await pending
    expect(progress.value).toBe(100)
    expect(uploading.value).toBe(false)
  })

  it('rejects a 413 with FILE_TOO_LARGE and a Spanish message', async () => {
    const { upload, error, uploading } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(413, { error: { code: 'FILE_TOO_LARGE', message: 'x' } })

    const rejection = await pending.catch((e: unknown) => e)
    expect(rejection).toBeInstanceOf(ApiRequestError)
    expect(rejection).toMatchObject({
      status: 413,
      code: 'FILE_TOO_LARGE',
      message: TOO_LARGE_MESSAGE,
    })
    expect(error.value).toBe(TOO_LARGE_MESSAGE)
    expect(uploading.value).toBe(false)
  })

  it('rejects a 415 with UNSUPPORTED_FILE_TYPE even without a C-02 body', async () => {
    const { upload, error } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(415)

    await expect(pending).rejects.toMatchObject({
      status: 415,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: UNSUPPORTED_MESSAGE,
    })
    expect(error.value).toBe(UNSUPPORTED_MESSAGE)
  })

  it('uses the C-02 message for other errors', async () => {
    const { upload, error } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(403, { error: { code: 'FORBIDDEN', message: 'No tienes permiso.' } })

    await expect(pending).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
    expect(error.value).toBe('No tienes permiso.')
  })

  it('falls back to INTERNAL when the error body is not C-02', async () => {
    const { upload, error } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(500, 'oops')

    await expect(pending).rejects.toMatchObject({ status: 500, code: 'INTERNAL' })
    expect(error.value).toBe(ERROR_MESSAGES.INTERNAL)
  })

  it('rejects a network failure with status 0', async () => {
    const { upload, error } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().fail()

    await expect(pending).rejects.toMatchObject({ status: 0, code: 'INTERNAL' })
    expect(error.value).toBe('No pudimos conectar con el servidor.')
  })

  it('validates a 2xx response with the schema', async () => {
    const { upload, error } = useUpload()
    const schema = z.object({ id: z.string() })

    const ok = upload('/candidates/me/resume', pdf(), { schema })
    lastXhr().respond(201, { id: 'f1' })
    await expect(ok).resolves.toEqual({ id: 'f1' })

    const bad = upload('/candidates/me/resume', pdf(), { schema })
    lastXhr().respond(201, { id: 1 })
    await expect(bad).rejects.toMatchObject({ status: 201, code: 'INTERNAL' })
    expect(error.value).toBe(ERROR_MESSAGES.INTERNAL)
  })

  it('clears the previous error when a new upload starts', async () => {
    const { upload, error } = useUpload()

    const first = upload('/candidates/me/resume', pdf())
    lastXhr().respond(415)
    await first.catch(() => undefined)
    expect(error.value).toBe(UNSUPPORTED_MESSAGE)

    const second = upload('/candidates/me/resume', pdf())
    expect(error.value).toBeNull()
    lastXhr().respond(201, { id: 'f1' })
    await second
    expect(error.value).toBeNull()
  })

  it('refreshes once on 401 and retries with the new token', async () => {
    let token = 'old'
    const refresh = vi.fn(async () => {
      token = 'new'
      return true
    })
    configureAuth({ getToken: () => token, refresh, onAuthFailure: vi.fn() })
    const { upload } = useUpload()
    const file = pdf()

    const pending = upload('/candidates/me/resume', file)
    const first = lastXhr()
    expect(first.headers.Authorization).toBe('Bearer old')
    first.respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' } })
    await flush()

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(FakeXhr.instances).toHaveLength(2)
    const second = lastXhr()
    expect(second.headers.Authorization).toBe('Bearer new')
    expect(second.body?.get('file')).toBe(file)
    second.respond(201, { id: 'f1' })

    await expect(pending).resolves.toEqual({ id: 'f1' })
  })

  it('calls onAuthFailure and rejects with UNAUTHENTICATED when the refresh fails', async () => {
    const onAuthFailure = vi.fn()
    configureAuth({ getToken: () => 'old', refresh: vi.fn(async () => false), onAuthFailure })
    const { upload, error } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' } })

    await expect(pending).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(onAuthFailure).toHaveBeenCalledTimes(1)
    expect(FakeXhr.instances).toHaveLength(1)
    expect(error.value).toBe('Debes iniciar sesión.')
  })

  it('does not send the file again on the account that signed in meanwhile', async () => {
    const refresh = vi.fn(async () => true)
    const onAuthFailure = vi.fn()
    configureAuth({ getToken: () => 'token', refresh, onAuthFailure })
    const { upload } = useUpload()

    const result = upload('/candidates/me/resume', pdf())
    startNewSession()
    lastXhr().respond(401)

    await expect(result).rejects.toMatchObject({ status: 401 })
    expect(FakeXhr.instances).toHaveLength(1)
    expect(refresh).not.toHaveBeenCalled()
    expect(onAuthFailure).not.toHaveBeenCalled()
  })

  it('keeps the session and rejects with the refresh error when it is not a 401', async () => {
    const onAuthFailure = vi.fn()
    const failure = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
    configureAuth({
      getToken: () => 'old',
      refresh: vi.fn(() => Promise.reject(failure)),
      onAuthFailure,
    })
    const { upload, error, uploading } = useUpload()

    const pending = upload('/candidates/me/resume', pdf())
    lastXhr().respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' } })

    await expect(pending).rejects.toBe(failure)
    expect(onAuthFailure).not.toHaveBeenCalled()
    expect(error.value).toBe('No pudimos conectar con el servidor.')
    expect(uploading.value).toBe(false)
  })

  it.each([
    ['/candidates/me/resume', 'image/png', 1, UNSUPPORTED_MESSAGE],
    ['/candidates/me/resume', 'application/pdf', 6, TOO_LARGE_MESSAGE],
    ['/candidates/me/photo', 'image/png', 4, 'La foto puede pesar hasta 3 MB.'],
    [
      '/candidates/me/photo',
      'image/gif',
      1,
      'Ese tipo de archivo no está permitido. La foto tiene que ser JPG, PNG o WebP.',
    ],
    ['/employers/me/logo', 'image/png', 4, 'El logo puede pesar hasta 3 MB.'],
    ['/employers/me/image?shape=WIDE', 'image/png', 4, 'La imagen puede pesar hasta 3 MB.'],
  ])(
    'to %s, a %s of %i MB is refused without sending it',
    async (path, type, megabytes, message) => {
      const { upload, uploading, error } = useUpload()
      const file = new File(['x'], 'archivo', { type })
      Object.defineProperty(file, 'size', { value: megabytes * 1024 * 1024 })

      await expect(upload(path, file)).rejects.toMatchObject({ message })
      expect(FakeXhr.instances).toHaveLength(0)
      expect(error.value).toBe(message)
      expect(uploading.value).toBe(false)
    },
  )
})
