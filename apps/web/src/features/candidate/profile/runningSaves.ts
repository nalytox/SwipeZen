import { currentSession } from '../../../api/client'
import { mayHaveArrived } from './saveFailure'

const MAX_WAIT_MS = 10_000

// What is being saved, with the session that sent it. Out of the screens, because they can be left
// and opened again before the answer.
const running = new Map<Promise<unknown>, number>()
let lostAnswer = false

export function trackSave<T>(request: Promise<T>): Promise<T> {
  const session = currentSession()
  running.set(request, session)
  return request
    .catch((error: unknown) => {
      if (session === currentSession() && mayHaveArrived(error)) lostAnswer = true
      throw error
    })
    .finally(() => running.delete(request))
}

// Something may have been saved without an answer: until the profile is asked for again, what is on
// the screen may be old.
export function hasLostAnswer(): boolean {
  return lostAnswer
}

export function forgetLostAnswer(): void {
  lostAnswer = false
}

// How each one ended does not matter: whoever sent it already says it. False if it takes too long.
export async function waitForSaves(): Promise<boolean> {
  const session = currentSession()
  const own = [...running].filter(([, sentIn]) => sentIn === session).map(([request]) => request)
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), MAX_WAIT_MS)
  })
  const saved = Promise.allSettled(own).then(() => true)
  return Promise.race([saved, limit]).finally(() => clearTimeout(timer))
}
