import { z } from 'zod'
import { ApiRequestError } from '../../../api/client'
import type { FieldErrors } from '../../auth/formErrors'

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === 'NOT_FOUND'
}

// The request may have arrived even so.
export function isNoAnswer(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 0
}

// Someone applied, and from then on the questions stay as they are.
export function isQuestionsLocked(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code === 'QUESTIONS_LOCKED'
}

// The offer is not as this page shows it: another tab changed it or deleted it.
export function isOutdated(error: unknown): boolean {
  const isWrongStatus = error instanceof ApiRequestError && error.code === 'INVALID_JOB_STATUS'
  return isWrongStatus || isNotFound(error)
}

const DetailsSchema = z.array(z.object({ path: z.string(), message: z.string() }))

// The fields a VALIDATION_ERROR complains about (C-02).
export function apiFieldErrors(error: unknown): FieldErrors {
  const details = error instanceof ApiRequestError ? error.details : undefined
  const { data = [] } = DetailsSchema.safeParse(details)
  return Object.fromEntries(data.map(({ path, message }) => [path, message]))
}
