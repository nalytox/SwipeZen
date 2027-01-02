<script setup lang="ts">
import { nextTick, onBeforeUnmount, useId, useTemplateRef, watch } from 'vue'
import { useToast } from '../../composables/useToast'

defineProps<{ title: string }>()
const open = defineModel<boolean>('open', { required: true })
const { toasts, dismiss } = useToast()

const titleId = useId()
const panel = useTemplateRef<HTMLElement>('panel')
let previouslyFocused: HTMLElement | null = null
let pressTouchedPanel = false

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableElements(): HTMLElement[] {
  return panel.value ? Array.from(panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)) : []
}

function close() {
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Tab') return

  const elements = focusableElements()
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!first || !last) {
    event.preventDefault()
    panel.value?.focus()
    return
  }
  const active = document.activeElement
  // Clicking the backdrop or a toast takes the focus out: Tab would go on through the page behind.
  if (!panel.value?.contains(active)) {
    event.preventDefault()
    first.focus()
  } else if (event.shiftKey && (active === first || active === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

// Selecting text can start in the panel and end on the backdrop, or the other way around. In both
// cases the browser sends the click to the backdrop, so the click alone does not tell.
function onPointer(event: PointerEvent) {
  const inPanel = event.target !== event.currentTarget
  pressTouchedPanel = inPanel || (event.type === 'pointerup' && pressTouchedPanel)
}

// The second click of a double one on what opened it is not meant to close it.
function onBackdropClick(event: MouseEvent) {
  if (!pressTouchedPanel && event.detail < 2) close()
}

// The browser drops the focus of an element that gets disabled (a button that starts loading) or
// removed, and the keyboard would continue on the page behind.
const focusKeeper = new MutationObserver(() => {
  const active = document.activeElement
  if (!active || active === document.body || active.matches(':disabled')) panel.value?.focus()
})

function activate() {
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.addEventListener('keydown', onKeydown)
  document.body.style.overflow = 'hidden'
  // On a phone they are over its title and its way out.
  toasts.value.forEach(({ id }) => dismiss(id))
  void nextTick(() => {
    if (!panel.value) return
    ;(focusableElements()[0] ?? panel.value).focus()
    focusKeeper.observe(panel.value, {
      subtree: true,
      childList: true,
      attributeFilter: ['disabled'],
    })
  })
}

function deactivate() {
  focusKeeper.disconnect()
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
  previouslyFocused?.focus()
  previouslyFocused = null
}

watch(open, (isOpen) => (isOpen ? activate() : deactivate()), { immediate: true })
onBeforeUnmount(() => {
  if (open.value) deactivate()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      data-modal-backdrop
      class="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4"
      @pointerdown="onPointer"
      @pointerup="onPointer"
      @click.self="onBackdropClick"
    >
      <div
        ref="panel"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        class="max-h-[90dvh] w-full overflow-y-auto rounded-t-block bg-white px-4 pt-6.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-block"
      >
        <header class="@container mb-4.5 px-2">
          <div class="flex flex-wrap items-baseline gap-x-4 gap-y-3.5">
            <h2
              :id="titleId"
              class="min-w-0 flex-1 basis-40 text-xl text-[length:min(var(--text-xl),100cqw/6.5)] font-bold"
            >
              {{ title }}
            </h2>
            <button type="button" class="link-quiet" @click="close">Volver</button>
          </div>
        </header>
        <slot />
      </div>
    </div>
  </Teleport>
</template>
