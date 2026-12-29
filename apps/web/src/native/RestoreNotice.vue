<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { homeRoute, safeRedirect } from '../router/guards'
import { useAuthStore } from '../stores/auth'

// Asking again, instead of waiting for the network to come back, also covers an API that is down.
const RETRY_MS = 10_000

const auth = useAuthStore()
const router = useRouter()
const retrying = ref(false)

async function retry() {
  try {
    await auth.restore()
  } catch {
    // The notice stays, and so does the session in the phone.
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
function retryIfVisible() {
  if (document.visibilityState === 'visible') void retry()
}

const timer = setInterval(retryIfVisible, RETRY_MS)
document.addEventListener('visibilitychange', retryIfVisible)
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', retryIfVisible)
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
