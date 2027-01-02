import type { ApplicationInput } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate, MatchDetail, SwipeDirection } from '@swipzen/shared/common'
import { shallowReactive } from 'vue'
import { apply, withdrawApplication } from '../../../api/candidate/applications'
import { discardPending, swipeOffer } from '../../../api/candidate/feed'
import { confirmMatch } from '../../../api/candidate/matches'
import { currentSession } from '../../../api/client'
import { mayHaveArrived } from '../applications/applyFailure'

type Decision = SwipeDirection | 'APPLY' | 'DISCARD' | 'WITHDRAW' | 'MATCH'

interface Sent {
  // Of the offer.
  id: string
  decision: Decision
  session: number
  request: Promise<unknown>
}

// Outlives each screen: going to Explorar before the API saves a decision would show its offer
// again. With the session, because the next account may still have that offer to decide.
const inFlight = shallowReactive(new Set<Sent>())
// The API may have saved one of these without its answer arriving.
const unconfirmed = new Set<Sent>()

async function track<T>(id: string, decision: Decision, request: Promise<T>): Promise<T> {
  const sent = { id, decision, session: currentSession(), request }
  inFlight.add(sent)
  try {
    return await request
  } catch (error) {
    if (mayHaveArrived(error)) unconfirmed.add(sent)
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

export function sendWithdrawal({
  id,
  jobOffer,
}: ApplicationForCandidate): Promise<ApplicationForCandidate> {
  return track(jobOffer.id, 'WITHDRAW', withdrawApplication(id))
}

export function sendMatch({ id, jobOffer }: ApplicationForCandidate): Promise<MatchDetail> {
  return track(jobOffer.id, 'MATCH', confirmMatch(id))
}

// Applying also saves that the offer interests them.
export function mayHaveSavedOpposite(id: string, direction: SwipeDirection): boolean {
  const opposite: Decision[] = direction === 'LEFT' ? ['RIGHT', 'APPLY'] : ['LEFT']
  return [...unconfirmed].some(
    (sent) =>
      sent.session === currentSession() && sent.id === id && opposite.includes(sent.decision),
  )
}

export function decisionsInFlight(...decisions: Decision[]): Sent[] {
  return [...inFlight].filter(
    (sent) => sent.session === currentSession() && decisions.includes(sent.decision),
  )
}

// Reactive: a screen can follow it.
export function offersBeingSaved(...decisions: Decision[]): string[] {
  return decisionsInFlight(...decisions).map(({ id }) => id)
}
