import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { computed, onScopeDispose, readonly, ref, shallowRef, watch } from 'vue'
import { getApplicants } from '../../../api/employer/applications'
import { ApiRequestError } from '../../../api/client'
import { apiErrorMessage } from '../../auth/formErrors'

const NEXT_PAGE_AT = 3

export function useApplicants(jobId: () => string) {
  const applications = shallowRef<ApplicationForEmployer[]>([])
  const nextCursor = ref<string | null>(null)
  const hasLoaded = ref(false)
  const loading = ref(false)
  const notFound = ref(false)
  const error = ref<string | null>(null)
  // Kept when the job changes: a decision may still be on its way, and if the person comes back and
  // it fails, its card has to return.
  const decided = ref(new Set<string>())
  let controller = new AbortController()

  const remaining = computed(() => applications.value.filter(({ id }) => !decided.value.has(id)))

  async function load() {
    const { signal } = controller
    loading.value = true
    error.value = null
    try {
      const page = await getApplicants(jobId(), nextCursor.value ?? undefined, signal)
      if (signal.aborted) return
      applications.value = [...applications.value, ...page.items]
      nextCursor.value = page.nextCursor
      hasLoaded.value = true
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof ApiRequestError && cause.code === 'NOT_FOUND') {
        notFound.value = true
        nextCursor.value = null
      } else {
        error.value = apiErrorMessage(cause)
      }
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  // Behind the card in view: on top of it, a tap already on its way would decide on someone else.
  function restore(id: string) {
    const shown = remaining.value[0]
    const returning = applications.value.find((application) => application.id === id)
    decided.value.delete(id)
    if (!shown || !returning) return
    const others = applications.value.filter((application) => application !== returning)
    others.splice(others.indexOf(shown) + 1, 0, returning)
    applications.value = others
  }

  function restart() {
    controller.abort()
    controller = new AbortController()
    applications.value = []
    nextCursor.value = null
    hasLoaded.value = false
    notFound.value = false
    void load()
  }

  watch(jobId, restart, { immediate: true })

  watch([() => remaining.value.length, nextCursor], ([left, cursor]) => {
    if (cursor !== null && left <= NEXT_PAGE_AT && !loading.value) void load()
  })

  onScopeDispose(() => controller.abort())

  return {
    remaining,
    jobTitle: computed(() => applications.value[0]?.jobOffer.title),
    hasLoaded: readonly(hasLoaded),
    hasMore: computed(() => nextCursor.value !== null),
    notFound: readonly(notFound),
    error: readonly(error),
    retry: load,
    markDecided: (id: string) => decided.value.add(id),
    restore,
  }
}
