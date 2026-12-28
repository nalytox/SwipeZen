import type { MatchDetail } from '@swipzen/shared/common'
import { computed, onScopeDispose, readonly, ref, shallowRef, watch } from 'vue'
import { getMatches } from '../../../api/employer/matches'
import { apiErrorMessage } from '../../auth/formErrors'

export function useMatches(jobOfferId: () => string | undefined) {
  // null until the first page arrives.
  const matches = shallowRef<MatchDetail[] | null>(null)
  const nextCursor = ref<string | null>(null)
  const error = ref<string | null>(null)
  let controller = new AbortController()
  let loadingMore: Promise<boolean> | null = null

  // Resolves to false when the list it was for is no longer wanted.
  async function loadPage(signal: AbortSignal): Promise<boolean> {
    try {
      const query = { jobOfferId: jobOfferId(), cursor: nextCursor.value ?? undefined }
      const page = await getMatches(query, signal)
      if (signal.aborted) return false
      const shown = matches.value ?? []
      const ids = new Set(shown.map(({ id }) => id))
      matches.value = [...shown, ...page.items.filter(({ id }) => !ids.has(id))]
      nextCursor.value = page.nextCursor
      return true
    } catch (cause) {
      if (signal.aborted) return false
      throw cause
    }
  }

  async function reload() {
    controller.abort()
    controller = new AbortController()
    const { signal } = controller
    matches.value = null
    nextCursor.value = null
    error.value = null
    loadingMore = null
    try {
      await loadPage(signal)
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    }
  }

  function loadMore() {
    if (loadingMore) return loadingMore
    const { signal } = controller
    const request = loadPage(signal).finally(() => {
      // A reload in the meantime may already have a request of its own.
      if (loadingMore === request) loadingMore = null
    })
    loadingMore = request
    return request
  }

  watch(jobOfferId, reload, { immediate: true })

  onScopeDispose(() => controller.abort())

  return {
    matches: readonly(matches),
    error: readonly(error),
    hasMore: computed(() => nextCursor.value !== null),
    reload,
    loadMore,
  }
}
