import type { Paginated } from '@swipzen/shared/common'
import { computed, onScopeDispose, readonly, ref, shallowRef } from 'vue'
import { apiErrorMessage } from '../../auth/formErrors'

// `getPage` gives null while what to ask for is not known yet: nothing is requested.
export function usePages<T extends { id: string }>(
  getPage: (cursor: string | undefined, signal: AbortSignal) => Promise<Paginated<T>> | null,
) {
  // null until the first page arrives.
  const items = shallowRef<T[] | null>(null)
  const nextCursor = ref<string | null>(null)
  const error = ref<string | null>(null)
  let controller = new AbortController()

  // An answer to a list that is no longer wanted changes nothing, not even if it is an error.
  async function loadPage(signal: AbortSignal) {
    try {
      const page = await getPage(nextCursor.value ?? undefined, signal)
      if (!page || signal.aborted) return
      const shown = items.value ?? []
      const ids = new Set(shown.map(({ id }) => id))
      items.value = [...shown, ...page.items.filter(({ id }) => !ids.has(id))]
      nextCursor.value = page.nextCursor
    } catch (cause) {
      if (!signal.aborted) throw cause
    }
  }

  async function reload() {
    controller.abort()
    controller = new AbortController()
    items.value = null
    nextCursor.value = null
    error.value = null
    try {
      await loadPage(controller.signal)
    } catch (cause) {
      error.value = apiErrorMessage(cause)
    }
  }

  onScopeDispose(() => controller.abort())

  return {
    items: computed(() => items.value),
    error: readonly(error),
    hasMore: computed(() => nextCursor.value !== null),
    reload,
    loadMore: () => loadPage(controller.signal),
  }
}
