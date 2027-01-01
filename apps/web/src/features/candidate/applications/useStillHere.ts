import { onBeforeUnmount } from 'vue'
import { onBeforeRouteLeave, useRouter, type RouteLocationNormalized } from 'vue-router'

// Whether the person is still on this screen, for an answer that arrives late. The next screen may
// take a while to download, or fail to: then it waits to know if they left.
export function useStillHere(): () => Promise<boolean> {
  const router = useRouter()
  const here = router.currentRoute.value.name
  let isUnmounted = false
  let leavingTo: RouteLocationNormalized | null = null
  let waiting: (() => void)[] = []

  function settle(to: RouteLocationNormalized) {
    // Another destination replaced it, and that one is still on its way.
    if (to !== leavingTo) return
    leavingTo = null
    for (const resolve of waiting) resolve()
    waiting = []
  }

  onBeforeRouteLeave((to) => {
    leavingTo = to
  })
  const stops = [router.afterEach((to) => settle(to)), router.onError((_error, to) => settle(to))]
  onBeforeUnmount(() => {
    isUnmounted = true
    // Nobody will listen when that navigation ends.
    if (leavingTo) settle(leavingTo)
    for (const stop of stops) stop()
  })

  return async () => {
    if (leavingTo) await new Promise<void>((resolve) => waiting.push(resolve))
    return !isUnmounted && router.currentRoute.value.name === here
  }
}
