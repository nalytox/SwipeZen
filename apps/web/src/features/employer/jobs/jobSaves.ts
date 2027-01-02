import { currentSession } from '../../../api/client'

const MAX_WAIT_MS = 10_000

// By offer, with the session that sent it. Out of the screen, because the offer can be left and
// opened again before the answer.
const running = new Map<string, { session: number; done: Promise<void> }>()

export function trackJobSave(id: string, done: Promise<void>): void {
  const save = { session: currentSession(), done }
  running.set(id, save)
  void done.finally(() => {
    if (running.get(id) === save) running.delete(id)
  })
}

// How it ended does not matter: whoever sent it already says it. False if it takes too long.
export async function waitForJobSave(id: string): Promise<boolean> {
  const save = running.get(id)
  if (save?.session !== currentSession()) return true
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), MAX_WAIT_MS)
  })
  return Promise.race([save.done.then(() => true), limit]).finally(() => clearTimeout(timer))
}
