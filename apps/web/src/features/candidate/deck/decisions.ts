import type { SwipeDirection } from '@swipzen/shared/common'
import { shallowReactive } from 'vue'
import { swipeOffer } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'

// Outlives each screen: going to Explorar before the API saves a decision would show its offer
// again. With the session, because the next account may still have that offer to decide.
const inFlight = shallowReactive(
  new Set<{ id: string; direction: SwipeDirection; session: number }>(),
)

export async function saveDecision(id: string, direction: SwipeDirection): Promise<void> {
  const sent = { id, direction, session: currentSession() }
  inFlight.add(sent)
  try {
    await swipeOffer(id, direction)
  } finally {
    inFlight.delete(sent)
  }
}

// Reactive: a screen can follow it.
export function offersBeingSaved(direction?: SwipeDirection): string[] {
  return [...inFlight]
    .filter((sent) => sent.session === currentSession())
    .filter((sent) => !direction || sent.direction === direction)
    .map(({ id }) => id)
}
