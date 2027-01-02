<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiRequestError } from '../api/client'
import { homeRoute, safeRedirect } from '../router/guards'
import { useAuthStore } from '../stores/auth'

// Asking again, instead of waiting for the network to come back, also covers an API that is down.
// If the API replaced the token and its answer got lost, the old one works for 10 seconds more. After
// that, using it closes the session (D-024), so every try without an answer needs another one soon.
const RETRY_MS = 3_000
// An API that answers with an error did not lose anything, and each request counts for its limit
// (D-023), which the phones behind an IP share: then it tries every 30 seconds.
const PAUSED_TURNS = 9
const API_FAILURES = [429, 500]

const auth = useAuthStore()
const router = useRouter()
const retrying = ref(false)

let turnsToSkip = 0
let running: Promise<void> | null = null

function retry(): Promise<void> {
  running ??= restore().finally(() => {
    running = null
  })
  return running
}

async function restore() {
  try {
    await auth.restore()
  } catch (error) {
    // The notice stays, and so does the session in the phone.
    const isApiFailure = error instanceof ApiRequestError && API_FAILURES.includes(error.status)
    turnsToSkip = isApiFailure ? PAUSED_TURNS : 0
    return
  }
  const { meta, query } = router.currentRoute.value
  if (!auth.role || !meta.guestOnly) return
  await router.replace(safeRedirect(query.redirect) ?? homeRoute(auth.role))
}

async function onClick() {
  if (retrying.value) return
  retrying.value = true
  await retry()
  retrying.value = false
}

// Without the app in sight nobody is waiting. Coming back to it asks right away.
const isVisible = () => document.visibilityState === 'visible'

function onTurn() {
  if (running || !isVisible()) return
  if (turnsToSkip > 0) turnsToSkip--
  else void retry()
}

function onVisibilityChange() {
  if (isVisible()) void retry()
}

const timer = setInterval(onTurn, RETRY_MS)
document.addEventListener('visibilitychange', onVisibilityChange)
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<template>
  <div class="px-4 pt-4">
    <div
      role="alert"
      class="mx-auto flex w-full max-w-md flex-wrap items-baseline gap-x-4 gap-y-3.5 rounded-block bg-lilac-50 px-6 py-4.5"
    >
      <p class="min-w-0 flex-1 basis-48 font-semibold">
        No pudimos recuperar tu sesión. Revisa tu conexión.
      </p>
      <button type="button" class="link" :aria-disabled="retrying || undefined" @click="onClick">
        {{ retrying ? 'Reintentando' : 'Reintentar' }}
      </button>
    </div>
  </div>
</template>
