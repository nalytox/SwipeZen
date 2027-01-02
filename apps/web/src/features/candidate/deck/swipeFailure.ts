import { ApiRequestError } from '../../../api/client'
import { mayHaveArrived } from '../applications/applyFailure'

export interface SwipeFailure {
  kind: 'decided' | 'unavailable' | 'profile' | 'unsaved'
  notice: string
}

export function swipeFailure(error: unknown, title: string, isInView: boolean): SwipeFailure {
  switch (error instanceof ApiRequestError ? error.code : undefined) {
    case 'ALREADY_SWIPED':
    case 'APPLICATION_DUPLICATE':
      return { kind: 'decided', notice: 'Ya habías decidido sobre esta oferta.' }
    case 'JOB_NOT_OPEN':
    case 'NOT_FOUND':
      return { kind: 'unavailable', notice: `«${title}» ya no está disponible.` }
    case 'PROFILE_INCOMPLETE':
      return { kind: 'profile', notice: 'Completa tu perfil para empezar a decidir.' }
    default: {
      const outcome = mayHaveArrived(error) ? 'No sabemos si se guardó' : 'No se guardó'
      const next = isInView ? 'Inténtalo de nuevo.' : 'Si vuelve a aparecer, decide de nuevo.'
      return { kind: 'unsaved', notice: `${outcome} tu decisión sobre «${title}». ${next}` }
    }
  }
}
