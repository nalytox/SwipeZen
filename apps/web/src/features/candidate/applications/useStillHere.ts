import { onBeforeUnmount } from 'vue'
import {
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'

// Whether the person is still on this screen, for an answer that arrives late. The next screen may
// take a while to download, or fail to: then it waits to know if they left.
export function useStillHere(): () => Promise<boolean> {
  const router = useRouter()
  const here = router.currentRoute.value.name
  let isUnmounted = false
  let leavingTo: RouteLocationNormalized | null = null
  let waiting: (() => void)[] = []

  function settle() {
    leavingTo = null
    for (const resolve of waiting) resolve()
    waiting = []
  }

  onBeforeRouteLeave((to) => {
    leavingTo = to
  })
  // Unless another destination replaced the one that ends, and that one is still on its way.
  const stops = [
    router.afterEach((to, _from, failure) => {
      const isLatest = !failure || isNavigationFailure(failure, NavigationFailureType.duplicated)
      if (isLatest || to === leavingTo) settle()
    }),
    router.onError((_error, to) => {
      if (to === leavingTo) settle()
    }),
  ]
  onBeforeUnmount(() => {
    isUnmounted = true
    // Nobody will listen when that navigation ends.
    settle()
    for (const stop of stops) stop()
  })

  return async () => {
    if (leavingTo) await new Promise<void>((resolve) => waiting.push(resolve))
    return !isUnmounted && router.currentRoute.value.name === here
  }
}
