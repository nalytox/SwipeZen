import { SecureStorage } from '@aparajita/capacitor-secure-storage'

const KEY = 'refresh-token'
// Signing in and renewing the session wait for the phone, and it could never answer.
const PHONE_TIMEOUT_MS = 5_000

// undefined until it is read. Kept here too: the phone answers late, and what matters is which
// token is the last one at this moment.
let current: string | null | undefined
let writing: Promise<void> = Promise.resolve()

// Rejects if the phone could not read it, which is not the same as not having one: the next call
// tries again.
export async function getRefreshToken(): Promise<string | null> {
  if (current !== undefined) return current
  const stored = await inTime(SecureStorage.getItem(KEY))
  // A login may have ended while it was reading.
  if (current === undefined) current = stored
  return current
}

export async function setRefreshToken(token: string | null): Promise<void> {
  current = token
  writing = writing.then(saveCurrent)
  // If it takes too long the session goes on in memory, and the phone saves it when it can. The next
  // write still waits its turn, so the last one wins.
  await inTime(writing).catch(() => {})
}

// For what the API answers to a request that sent `sent`: if someone signed in or out meanwhile,
// that answer belongs to another session.
export async function replaceRefreshToken(sent: string, next: string | null): Promise<void> {
  if (current === sent) await setRefreshToken(next)
}

function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Secure storage timeout')), PHONE_TIMEOUT_MS)
  })
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer))
}

// One at a time and always the last one, so that a slow write does not bring back an old token.
async function saveCurrent(): Promise<void> {
  try {
    if (current) await SecureStorage.setItem(KEY, current)
    else await SecureStorage.removeItem(KEY)
  } catch {
    // The session goes on until the app closes. The one that was there no longer works, and using
    // it would look like a theft (D-024).
    await SecureStorage.removeItem(KEY).catch(() => {})
  }
}
