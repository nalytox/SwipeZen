import type { SwipeDirection } from '@swipzen/shared/common'
import { swipeOffer } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'

// A request on a dead network may never answer.
const MAX_WAIT_MS = 10_000

// Outlives each screen: going to Explorar before the API saves a decision would show its offer
// again. With the session, because the next account may still have that offer to decide.
const inFlight = new Set<{ id: string; session: number; saving: Promise<void> }>()

export async function saveDecision(id: string, direction: SwipeDirection): Promise<void> {
  const saving = swipeOffer(id, direction)
  const sent = { id, session: currentSession(), saving }
  inFlight.add(sent)
  try {
    await saving
  } finally {
    inFlight.delete(sent)
  }
}

const ownInFlight = () => [...inFlight].filter(({ session }) => session === currentSession())

export function offersBeingSaved(): string[] {
  return ownInFlight().map(({ id }) => id)
}

// For a list that depends on them. It never rejects: whoever decided already tells what failed.
export async function decisionsSettled(): Promise<void> {
  const decisions = ownInFlight()
  if (decisions.length === 0) return
  await Promise.race([
    Promise.allSettled(decisions.map(({ saving }) => saving)),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ])
}
