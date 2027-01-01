import { ApiRequestError } from '../../../api/client'

export type ApplyFailure = 'duplicate' | 'unavailable' | 'incomplete' | 'questions' | 'unsent'

export function applyFailure(error: unknown): ApplyFailure {
  switch (error instanceof ApiRequestError ? error.code : undefined) {
    case 'APPLICATION_DUPLICATE':
      return 'duplicate'
    case 'JOB_NOT_OPEN':
    case 'NOT_FOUND':
      return 'unavailable'
    case 'PROFILE_INCOMPLETE':
    case 'RESUME_REQUIRED':
      return 'incomplete'
    case 'VALIDATION_ERROR':
      return 'questions'
    default:
      return 'unsent'
  }
}

// Without a clear refusal from the API, the application may have been saved.
export function mayHaveArrived(error: unknown): boolean {
  return !(error instanceof ApiRequestError) || error.status < 400 || error.status >= 500
}
