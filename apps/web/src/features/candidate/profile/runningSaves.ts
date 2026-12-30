import { currentSession } from '../../../api/client'

const MAX_WAIT_MS = 10_000

// What is being saved, with the session that sent it. Out of the screens, because they can be left
// and opened again before the answer.
const running = new Map<Promise<unknown>, number>()

export function trackSave<T>(request: Promise<T>): Promise<T> {
  running.set(request, currentSession())
  return request.finally(() => running.delete(request))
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
