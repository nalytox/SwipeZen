import type { MatchDetail } from '@swipzen/shared/common'
import { computed, onScopeDispose, readonly, ref, shallowRef, watch } from 'vue'
import { getMatches } from '../../../api/employer/matches'
import { apiErrorMessage } from '../../auth/formErrors'

// `jobOfferId` is null while the offer to ask for is not known yet: nothing is requested.
export function useMatches(jobOfferId: () => string | null | undefined) {
  // null until the first page arrives.
  const matches = shallowRef<MatchDetail[] | null>(null)
  const nextCursor = ref<string | null>(null)
  const error = ref<string | null>(null)
  let controller = new AbortController()

  // An answer to a list that is no longer wanted changes nothing, not even if it is an error.
  async function loadPage(signal: AbortSignal) {
    try {
      const query = { jobOfferId: jobOfferId() ?? undefined, cursor: nextCursor.value ?? undefined }
      const page = await getMatches(query, signal)
      if (signal.aborted) return
      const shown = matches.value ?? []
      const ids = new Set(shown.map(({ id }) => id))
      matches.value = [...shown, ...page.items.filter(({ id }) => !ids.has(id))]
      nextCursor.value = page.nextCursor
    } catch (cause) {
      if (!signal.aborted) throw cause
    }
  }

  async function reload() {
    controller.abort()
    controller = new AbortController()
    const { signal } = controller
    matches.value = null
    nextCursor.value = null
    error.value = null
    if (jobOfferId() === null) return
    try {
      await loadPage(signal)
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    }
  }

  watch(jobOfferId, reload, { immediate: true })

  onScopeDispose(() => controller.abort())

  return {
    matches: readonly(matches),
    error: readonly(error),
    hasMore: computed(() => nextCursor.value !== null),
    reload,
    loadMore: () => loadPage(controller.signal),
  }
}
