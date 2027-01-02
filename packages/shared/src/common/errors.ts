import { z } from 'zod'

export const ERROR_CODES = {
  VALIDATION_ERROR: 400,
  TOKEN_INVALID: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  ALREADY_SWIPED: 409,
  JOB_NOT_OPEN: 409,
  INVALID_JOB_STATUS: 409,
  QUESTIONS_LOCKED: 409,
  APPLICATION_DUPLICATE: 409,
  ALREADY_REVIEWED: 409,
  INVALID_TRANSITION: 409,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 415,
  PROFILE_INCOMPLETE: 422,
  RESUME_REQUIRED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const

export type ErrorCode = keyof typeof ERROR_CODES

export const ErrorCodeSchema = z.enum(Object.keys(ERROR_CODES) as [ErrorCode, ...ErrorCode[]])

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  TOKEN_INVALID: 'El enlace ya fue usado o venció.',
  UNAUTHENTICATED: 'Debes iniciar sesión.',
  INVALID_CREDENTIALS: 'Correo o contraseña incorrectos.',
  FORBIDDEN: 'No tienes permiso para hacer esto.',
  NOT_FOUND: 'No encontramos lo que buscas.',
  EMAIL_TAKEN: 'Ya existe una cuenta con ese correo.',
  ALREADY_SWIPED: 'Ya respondiste a esta oferta.',
  JOB_NOT_OPEN: 'Esta oferta ya no está disponible.',
  INVALID_JOB_STATUS: 'No se puede cambiar la oferta a ese estado.',
  QUESTIONS_LOCKED: 'No puedes editar las preguntas de una oferta con postulaciones.',
  APPLICATION_DUPLICATE: 'Ya postulaste a esta oferta.',
  ALREADY_REVIEWED: 'Esta postulación ya fue evaluada.',
  INVALID_TRANSITION: 'Esta acción no está permitida para el estado actual de la postulación.',
  FILE_TOO_LARGE: 'El archivo supera el tamaño máximo permitido.',
  UNSUPPORTED_FILE_TYPE: 'El tipo de archivo no está permitido.',
  PROFILE_INCOMPLETE: 'Completa tu perfil para poder postular.',
  RESUME_REQUIRED: 'Sube un CV para poder postular.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
  INTERNAL: 'Ocurrió un error inesperado. Inténtalo más tarde.',
}

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
})
export type ApiError = z.infer<typeof ApiErrorSchema>
