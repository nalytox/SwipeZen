import { COVER_LETTER_MAX } from '@swipzen/shared/candidate'
import { defineStore } from 'pinia'
import { z } from 'zod'
import { isNative } from '../../../native/platform'
import { useAuthStore } from '../../../stores/auth'

const STORAGE_KEY = 'swipzen.applyDrafts'
export const LAST_STEP = 4

const DraftSchema = z.object({
  step: z.int().min(0).max(LAST_STEP),
  answers: z.record(z.string(), z.boolean()),
  coverLetter: z.string().max(COVER_LETTER_MAX),
  // The texts that were answered, by id, to notice when the company changes them.
  questions: z.record(z.string(), z.string()),
})
export type ApplyDraft = z.infer<typeof DraftSchema>

const SavedSchema = z.object({ userId: z.string(), drafts: z.record(z.string(), DraftSchema) })
type Saved = z.infer<typeof SavedSchema>

// Android can close the app while it is in the background, and a new one starts with an empty
// sessionStorage. In a browser the letter must not outlive the tab: the computer may be shared.
const storage = () => (isNative() ? localStorage : sessionStorage)

function read(): Saved | null {
  try {
    return SavedSchema.parse(JSON.parse(storage().getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return null
  }
}

export const useApplyDraftStore = defineStore('applyDraft', () => {
  const auth = useAuthStore()
  let saved = read()

  function write() {
    try {
      storage().setItem(STORAGE_KEY, JSON.stringify(saved))
    } catch {
      // Full or blocked: the draft lasts until the page reloads.
    }
  }

  // Tied to the account that opens it: an answer that arrives late must not touch those of the next.
  function open(offerId: string) {
    const userId = auth.user?.id
    const isSameAccount = () => userId !== undefined && auth.user?.id === userId
    const own = () => (saved?.userId === userId ? saved?.drafts : undefined)

    return {
      isSameAccount,
      initial: own()?.[offerId],
      save(draft: ApplyDraft) {
        if (userId === undefined || !isSameAccount()) return
        saved = { userId, drafts: { ...own(), [offerId]: draft } }
        write()
      },
      remove() {
        const drafts = own()
        if (!drafts) return
        delete drafts[offerId]
        write()
      },
    }
  }

  function clear() {
    saved = null
    try {
      storage().removeItem(STORAGE_KEY)
    } catch {
      // Blocked: there was nothing saved.
    }
  }

  function forgetOthers(userId: string) {
    if (saved && saved.userId !== userId) clear()
  }

  return { open, clear, forgetOthers }
})
