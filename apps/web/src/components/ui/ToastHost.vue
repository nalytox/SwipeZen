<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useToast } from '../../composables/useToast'

const { toasts, dismiss } = useToast()

const host = useTemplateRef<HTMLElement>('host')
let cameFrom: HTMLElement | null = null

function onFocusin({ relatedTarget }: FocusEvent) {
  if (relatedTarget instanceof HTMLElement && host.value?.contains(relatedTarget)) return
  cameFrom = relatedTarget instanceof HTMLElement ? relatedTarget : null
}

// One that goes, by hand or by itself, takes the focus with it: it goes back to where it was,
// without moving the page.
watch(toasts, async () => {
  if (!host.value?.contains(document.activeElement)) return
  await nextTick()
  if (document.activeElement === document.body) cameFrom?.focus({ preventScroll: true })
})
</script>

<template>
  <!-- On a desktop the menu is at the top, so they go to the corner where a modal does not reach. -->
  <div
    ref="host"
    aria-live="polite"
    class="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:top-auto lg:bottom-0 lg:items-end"
    @focusin="onFocusin"
  >
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="pointer-events-auto flex w-full max-w-sm flex-wrap items-baseline gap-x-4 gap-y-3.5 rounded-block px-6 py-4.5 text-white"
      :class="toast.kind === 'error' ? 'bg-danger' : 'bg-ink'"
    >
      <p class="min-w-0 flex-1 basis-48 font-semibold">{{ toast.message }}</p>
      <button
        type="button"
        class="link outline-white"
        aria-label="Cerrar aviso"
        @click="dismiss(toast.id)"
      >
        Cerrar
      </button>
    </div>
  </div>
</template>
