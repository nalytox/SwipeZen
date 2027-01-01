import { ref, type Ref } from 'vue'
import type { ZodType } from 'zod'
import {
  ApiErrorSchema,
  checkFile,
  ERROR_MESSAGES,
  FILE_LIMITS,
  type FileKind,
} from '@swipzen/shared/common'
import {
  ApiRequestError,
  apiUrl,
  currentSession,
  getAuthToken,
  recoverFromUnauthorized,
} from '../api/client'

// Each path takes one kind of file (docs/api).
const KIND_BY_PATH: Record<string, FileKind> = {
  '/candidates/me/resume': 'CV',
  '/candidates/me/photo': 'PHOTO',
  '/employers/me/logo': 'LOGO',
  '/employers/me/image': 'COMPANY_IMAGE',
}
const NAMES: Record<FileKind, string> = {
  CV: 'El CV',
  PHOTO: 'La foto',
  LOGO: 'El logo',
  COMPANY_IMAGE: 'La imagen',
  JOB_IMAGE: 'La imagen',
}
const NETWORK_ERROR_MESSAGE = 'No pudimos conectar con el servidor.'

export interface UploadOptions<T> {
  field?: string
  schema?: ZodType<T>
}

export interface UseUpload {
  progress: Ref<number>
  uploading: Ref<boolean>
  error: Ref<string | null>
  upload<T>(path: string, file: File, options?: UploadOptions<T>): Promise<T>
}

interface RawResponse {
  status: number
  text: string
}

export function useUpload(): UseUpload {
  const progress = ref(0)
  const uploading = ref(false)
  const error = ref<string | null>(null)

  function send(path: string, file: File, field: string): Promise<RawResponse> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', apiUrl(path))
      xhr.withCredentials = true
      xhr.setRequestHeader('Accept', 'application/json')
      const token = getAuthToken()
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          progress.value = Math.round((event.loaded / event.total) * 100)
        }
      }
      xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText })
      xhr.onerror = () => reject(new ApiRequestError(0, 'INTERNAL', NETWORK_ERROR_MESSAGE))
      xhr.onabort = () => reject(new ApiRequestError(0, 'INTERNAL', NETWORK_ERROR_MESSAGE))

      const body = new FormData()
      body.append(field, file)
      xhr.send(body)
    })
  }

  async function upload<T>(path: string, file: File, options: UploadOptions<T> = {}): Promise<T> {
    const field = options.field ?? 'file'
    const kind = KIND_BY_PATH[path.split('?')[0]!]
    progress.value = 0
    uploading.value = true
    error.value = null

    try {
      const problem = kind && checkFile(kind, file)
      if (problem) throw fileError(problem, kind)
      const session = currentSession()
      let response = await send(path, file, field)
      // Same rule as apiFetch: /auth/* 401s mean bad credentials, so refreshing there would loop.
      if (response.status === 401 && !path.startsWith('/auth/')) {
        if (await recoverFromUnauthorized(session)) {
          progress.value = 0
          response = await send(path, file, field)
        }
      }
      const data = parseResponse(response, options.schema, kind)
      progress.value = 100
      return data
    } catch (caught) {
      const apiError =
        caught instanceof ApiRequestError
          ? caught
          : new ApiRequestError(0, 'INTERNAL', ERROR_MESSAGES.INTERNAL)
      error.value = apiError.message
      throw apiError
    } finally {
      uploading.value = false
    }
  }

  return { progress, uploading, error, upload }
}

function parseResponse<T>(response: RawResponse, schema?: ZodType<T>, kind?: FileKind): T {
  if (response.status < 200 || response.status >= 300) throw toApiError(response, kind)

  const data = response.text ? safeJson(response.text) : undefined
  if (!schema) return data as T

  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    throw new ApiRequestError(
      response.status,
      'INTERNAL',
      ERROR_MESSAGES.INTERNAL,
      parsed.error.issues,
    )
  }
  return parsed.data
}

type FileProblem = 'FILE_TOO_LARGE' | 'UNSUPPORTED_FILE_TYPE'

// The same whether it is known before sending or the API is the one that says no.
function fileError(problem: FileProblem, kind?: FileKind): ApiRequestError {
  const status = problem === 'FILE_TOO_LARGE' ? 413 : 415
  if (!kind) return new ApiRequestError(status, problem, ERROR_MESSAGES[problem])
  if (problem === 'FILE_TOO_LARGE') {
    const message = `${NAMES[kind]} puede pesar hasta ${FILE_LIMITS[kind].maxMegabytes} MB.`
    return new ApiRequestError(status, problem, message)
  }
  const types = kind === 'CV' ? 'un PDF' : 'JPG, PNG o WebP'
  const message = `Ese tipo de archivo no está permitido. ${NAMES[kind]} tiene que ser ${types}.`
  return new ApiRequestError(status, problem, message)
}

function toApiError({ status, text }: RawResponse, kind?: FileKind): ApiRequestError {
  // Body-size and type rejections can come from a proxy without a C-02 body, so map by status.
  if (status === 413) return fileError('FILE_TOO_LARGE', kind)
  if (status === 415) return fileError('UNSUPPORTED_FILE_TYPE', kind)

  const parsed = ApiErrorSchema.safeParse(safeJson(text))
  if (!parsed.success) return new ApiRequestError(status, 'INTERNAL', ERROR_MESSAGES.INTERNAL)
  const { code, message, details } = parsed.data.error
  return new ApiRequestError(status, code, message, details)
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
