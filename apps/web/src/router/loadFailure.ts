import { START_LOCATION, type RouteLocationNormalized, type Router } from 'vue-router'
import { useToast } from '../composables/useToast'

// It also has to help when a new version replaced the files of this one: only a reload fixes that.
const NOTICE = 'No pudimos abrir la pantalla. Revisa tu conexión o recarga la página.'

// A link says nothing by itself when the screen behind it cannot be downloaded.
export function warnLoadFailures(router: Router): void {
  const { toasts, show } = useToast()
  let latest: RouteLocationNormalized | null = null

  router.beforeEach((to) => {
    latest = to
  })

  router.onError((error, to, from) => {
    // With a handler the router no longer logs the error by itself.
    console.error(error)
    // App shows the failure of the first load, and one left behind by a newer navigation is no news.
    if (from === START_LOCATION || to !== latest) return
    // Some screens catch the failure of their own navigation, after this handler, and say it better.
    const lastId = toasts.value.at(-1)?.id ?? 0
    setTimeout(() => {
      const isTold = toasts.value.some(({ id, message }) => id > lastId || message === NOTICE)
      if (!isTold) show(NOTICE, 'error')
    })
  })
}
