import { ApiRequestError } from '../../../api/client'

export interface SwipeFailure {
  kind: 'decided' | 'unavailable' | 'profile' | 'unsaved'
  notice: string
}

// What to do next depends on whether the offer is still the one in view.
export function swipeFailure(
  error: unknown,
  title: string,
  next = 'Inténtalo de nuevo.',
): SwipeFailure {
  switch (error instanceof ApiRequestError ? error.code : undefined) {
    case 'ALREADY_SWIPED':
    case 'APPLICATION_DUPLICATE':
      return { kind: 'decided', notice: 'Ya habías decidido sobre esta oferta.' }
    case 'JOB_NOT_OPEN':
    case 'NOT_FOUND':
      return { kind: 'unavailable', notice: `«${title}» ya no está disponible.` }
    case 'PROFILE_INCOMPLETE':
      return { kind: 'profile', notice: 'Completa tu perfil para empezar a decidir.' }
    default:
      return {
        kind: 'unsaved',
        notice: `No se guardó tu decisión sobre «${title}». ${next}`,
      }
  }
}
