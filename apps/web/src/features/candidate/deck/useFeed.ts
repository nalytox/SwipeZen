import type { FeedFilters } from '@swipzen/shared/candidate'
import type { JobOfferCard, SwipeDirection } from '@swipzen/shared/common'
import { computed, onScopeDispose, readonly, ref, shallowRef, watch, type Ref } from 'vue'
import { getFeed } from '../../../api/candidate/feed'
import { apiErrorMessage } from '../../auth/formErrors'
import { decisionsInFlight, saveDecision } from './decisions'
import { swipeFailure } from './swipeFailure'

const NEXT_PAGE_AT = 3

export function useFeed(filters: Readonly<Ref<FeedFilters>>) {
  const offers = shallowRef<JobOfferCard[]>([])
  const nextCursor = ref<string | null>(null)
  const hasLoaded = ref(false)
  const loading = ref(false)
  const error = ref<string | null>(null)
  // Kept when the filters change: the API may build the new list before saving a decision that is
  // still on its way, and if that one fails, its offer has to come back.
  const decided = ref(new Set<string>())
  const settledDecisions = ref(0)
  let controller = new AbortController()

  const remaining = computed(() => offers.value.filter(({ id }) => !decided.value.has(id)))

  async function load() {
    const { signal } = controller
    loading.value = true
    error.value = null
    try {
      const page = await getFeed(filters.value, nextCursor.value ?? undefined, signal)
      if (signal.aborted) return
      offers.value = [...offers.value, ...page.items]
      nextCursor.value = page.nextCursor
      hasLoaded.value = true
    } catch (cause) {
      if (!signal.aborted) error.value = apiErrorMessage(cause)
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  // Behind the card in view: on top of it, a tap already on its way would decide on another offer.
  function restore(id: string) {
    const shown = remaining.value[0]
    const returning = offers.value.find((offer) => offer.id === id)
    decided.value.delete(id)
    if (!shown || !returning) return
    const others = offers.value.filter((offer) => offer !== returning)
    others.splice(others.indexOf(shown) + 1, 0, returning)
    offers.value = others
  }

  async function follow(id: string, request: Promise<unknown>) {
    decided.value.add(id)
    try {
      await request
    } catch (cause) {
      const { kind } = swipeFailure(cause, '')
      if (kind === 'profile' || kind === 'unsaved') {
        restore(id)
        return
      }
    }
    settledDecisions.value++
  }
  // Decided on another screen, which already tells the person if it fails.
  for (const { id, decision, request } of decisionsInFlight()) {
    // The offers of Por completar are not in this list.
    if (decision !== 'DISCARD') void follow(id, request)
  }

  function decide(id: string, direction: SwipeDirection) {
    const request = saveDecision(id, direction)
    void follow(id, request)
    return request
  }

  function restart() {
    controller.abort()
    controller = new AbortController()
    offers.value = []
    nextCursor.value = null
    hasLoaded.value = false
    void load()
  }

  // By content: opening the panel or changing the currency alone asks for the same offers.
  watch(() => JSON.stringify(filters.value), restart, { immediate: true })

  watch([() => remaining.value.length, nextCursor], ([left, cursor]) => {
    if (cursor !== null && left <= NEXT_PAGE_AT && !loading.value) void load()
  })

  onScopeDispose(() => controller.abort())

  return {
    remaining,
    hasOffers: computed(() => offers.value.length > 0),
    hasLoaded: readonly(hasLoaded),
    hasMore: computed(() => nextCursor.value !== null),
    error: readonly(error),
    top: computed(() => remaining.value[0]),
    retry: load,
    decide,
    settledDecisions: readonly(settledDecisions),
  }
}
