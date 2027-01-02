import { App } from '@capacitor/app'
import { watch } from 'vue'
import type { Router } from 'vue-router'
import { useApplyDraftStore } from '../features/candidate/applications/applyDraft'
import { useAuthStore } from '../stores/auth'
import { clearFiles } from './clearFiles'

// Behind these there is only the login, or the session that was just closed.
export const EXIT_ROUTES = ['candidate.home', 'employer.home', 'auth.login']

export function startNativeApp(router: Router): void {
  void App.addListener('backButton', ({ canGoBack }) => goBack(router, canGoBack))
  // The keyboard shrinks the WebView, which can leave the field out of sight or under the menu.
  window.addEventListener('resize', showFocusedField)

  void clearFiles()
  const auth = useAuthStore()
  watch(
    () => auth.isAuthenticated,
    (isAuthenticated) => {
      if (!isAuthenticated) void clearFiles()
    },
  )
  // With a session that expired, the letter waits for its owner to sign in.
  watch(
    () => auth.user?.id,
    (userId) => {
      if (userId) useApplyDraftStore().forgetOthers(userId)
    },
  )
  auth.$onAction(({ name, after }) => {
    if (name !== 'logout') return
    // Right away, because the app can be closed while the API answers. And again at the end, in case
    // the wizard saved something meanwhile.
    useApplyDraftStore().clear()
    after(() => useApplyDraftStore().clear())
  })
}

function goBack(router: Router, canGoBack: boolean): void {
  // Same way out as in a browser: an open modal closes with Escape and cancels the event.
  const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
  if (!document.dispatchEvent(escape)) return

  const { name, query } = router.currentRoute.value
  // The filters are the same route with a query, on top of the entry they were opened from.
  const isExit = EXIT_ROUTES.includes(String(name)) && query.filtros !== '1'
  if (!canGoBack || isExit) {
    void App.minimizeApp()
  } else {
    router.back()
  }
}

function showFocusedField(): void {
  const field = document.activeElement
  if (field?.matches('input, textarea, select')) field.scrollIntoView({ block: 'nearest' })
}
