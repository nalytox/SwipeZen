import { ApiRequestError } from '../../../api/client'

export interface ReviewFailure {
  // The application no longer waits for an answer, so there is nothing to try again. Otherwise,
  // each screen adds to the notice what to do next.
  isSettled: boolean
  notice: string
}

export function reviewFailure(error: unknown, name: string): ReviewFailure {
  switch (error instanceof ApiRequestError ? error.code : undefined) {
    case 'ALREADY_REVIEWED':
      return { isSettled: true, notice: `Ya habías respondido a ${name}.` }
    case 'INVALID_TRANSITION':
      return { isSettled: true, notice: `${name} retiró su postulación.` }
    case 'NOT_FOUND':
      return { isSettled: true, notice: `La postulación de ${name} ya no está disponible.` }
    default:
      return { isSettled: false, notice: `No sabemos si se guardó tu decisión sobre ${name}.` }
  }
}
