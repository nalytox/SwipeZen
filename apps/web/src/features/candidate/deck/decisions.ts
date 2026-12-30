import type { ApplicationInput } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate, SwipeDirection } from '@swipzen/shared/common'
import { shallowReactive } from 'vue'
import { apply } from '../../../api/candidate/applications'
import { discardPending, swipeOffer } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'
import { mayHaveArrived } from '../applications/applyFailure'

type Decision = SwipeDirection | 'APPLY' | 'DISCARD'

interface Sent {
  id: string
  decision: Decision
  session: number
  request: Promise<unknown>
}

// Outlives each screen: going to Explorar before the API saves a decision would show its offer
// again. With the session, because the next account may still have that offer to decide.
const inFlight = shallowReactive(new Set<Sent>())
// The API may have saved one of these without its answer arriving. Not a discard: its offer was
// already decided.
const unconfirmed = new Set<Sent>()

async function track<T>(id: string, decision: Decision, request: Promise<T>): Promise<T> {
  const sent = { id, decision, session: currentSession(), request }
  inFlight.add(sent)
  try {
    return await request
  } catch (error) {
    if (decision !== 'DISCARD' && mayHaveArrived(error)) unconfirmed.add(sent)
    throw error
  } finally {
    inFlight.delete(sent)
  }
}

export function saveDecision(id: string, direction: SwipeDirection): Promise<void> {
  return track(id, direction, swipeOffer(id, direction))
}

export function sendApplication(input: ApplicationInput): Promise<ApplicationForCandidate> {
  return track(input.jobOfferId, 'APPLY', apply(input))
}

export function discardOffer(id: string): Promise<void> {
  return track(id, 'DISCARD', discardPending(id))
}

// Applying also saves that the offer interests them.
export function mayHaveSavedOpposite(id: string, direction: SwipeDirection): boolean {
  return [...unconfirmed].some(
    (sent) =>
      sent.session === currentSession() &&
      sent.id === id &&
      (sent.decision === 'LEFT') !== (direction === 'LEFT'),
  )
}

export function decisionsInFlight(): Sent[] {
  return [...inFlight].filter((sent) => sent.session === currentSession())
}

// Reactive: a screen can follow it.
export function offersBeingSaved(decision?: Decision): string[] {
  return decisionsInFlight()
    .filter((sent) => !decision || sent.decision === decision)
    .map(({ id }) => id)
}
