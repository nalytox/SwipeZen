import { ApiRequestError } from '../../../api/client'

// The application is no longer as the screen shows it: trying again would give the same answer.
export function hasChanged(error: unknown): boolean {
  return (
    error instanceof ApiRequestError && ['INVALID_TRANSITION', 'NOT_FOUND'].includes(error.code)
  )
}
