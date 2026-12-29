import type { SwipeDirection } from '@swipzen/shared/common'
import { swipeOffer } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'

// Outlives each screen: going to Explorar before the API saves a decision would show its offer
// again. With the session, because the next account may still have that offer to decide.
const inFlight = new Set<{ id: string; session: number }>()

export async function saveDecision(id: string, direction: SwipeDirection): Promise<void> {
  const sent = { id, session: currentSession() }
  inFlight.add(sent)
  try {
    await swipeOffer(id, direction)
  } finally {
    inFlight.delete(sent)
  }
}

export function offersBeingSaved(): string[] {
  return [...inFlight].filter(({ session }) => session === currentSession()).map(({ id }) => id)
}
