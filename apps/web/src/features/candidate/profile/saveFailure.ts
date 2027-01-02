import { ApiRequestError } from '../../../api/client'
import { apiErrorMessage } from '../../auth/formErrors'

// Without a clear refusal from the API, it may have been saved and only the answer got lost.
export function mayHaveArrived(error: unknown): boolean {
  return !(error instanceof ApiRequestError) || error.status < 400 || error.status >= 500
}

// `refused` is for a toast, which has to say what it is about.
export function saveFailure(error: unknown, unsure: string, refused = ''): string {
  const notice = mayHaveArrived(error) ? unsure : refused
  return `${notice} ${apiErrorMessage(error)}`.trim()
}
