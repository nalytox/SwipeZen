import { onBeforeUnmount, type Ref } from 'vue'
import {
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'
import { useAuthStore } from '../../../stores/auth'

// Asks before leaving the page with something written in the form. Returns the same question for the
// other ways to close it.
export function useUnsavedChanges(form: object, submitting: Ref<boolean>): () => boolean {
  const auth = useAuthStore()
  const router = useRouter()
  const initial = JSON.stringify(form)

  // The next screen may redirect or take a while to download: until then, one answer is enough.
  let hasAccepted = false
  let leavingTo: RouteLocationNormalized | null = null

  // Without a session there is nowhere to stay.
  function hasChanges() {
    return !hasAccepted && auth.user !== null && JSON.stringify(form) !== initial
  }

  function canDiscard() {
    return !hasChanges() || window.confirm('¿Descartar lo que escribiste?')
  }

  onBeforeRouteLeave((to) => {
    leavingTo = to
    // Changing screens does not stop the request, and if it fails a toast says so.
    if (submitting.value || !hasChanges()) return
    hasAccepted = canDiscard()
    return hasAccepted
  })
  const stops = [
    router.afterEach((_to, _from, failure) => {
      // Canceled by a newer navigation, which is still on its way.
      if (!isNavigationFailure(failure, NavigationFailureType.cancelled)) hasAccepted = false
    }),
    router.onError((_error, to) => {
      if (to === leavingTo) hasAccepted = false
    }),
  ]

  // Also while it saves: reloading can cut the request.
  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (hasChanges()) event.preventDefault()
  }
  window.addEventListener('beforeunload', onBeforeUnload)

  onBeforeUnmount(() => {
    for (const stop of stops) stop()
    window.removeEventListener('beforeunload', onBeforeUnload)
  })

  return canDiscard
}
