<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useSwipe, type SwipeDirection } from '../../composables/useSwipe'

const props = defineProps<{ threshold: number }>()

const emit = defineEmits<{ swipe: [dir: SwipeDirection]; gone: [] }>()

// The circle stays complete for a moment before the card leaves.
const HOLD_MS = 560
// Matches the duration-280 class of the exit.
const LEAVE_MS = 280

const el = useTemplateRef<HTMLElement>('card')
const decided = ref<SwipeDirection | null>(null)
const isLeaving = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

const {
  offsetX,
  isDragging,
  pull: dragPull,
  swipe,
} = useSwipe(el, { threshold: () => props.threshold, onSwipe: decide })

const pull = computed(() => decided.value ?? dragPull.value)

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// `swipe` goes out at once, so leaving the screen mid-flight cannot lose the decision. `gone` waits
// for the animation, so the deck does not swap cards before it ends.
function decide(dir: SwipeDirection) {
  if (decided.value) return
  emit('swipe', dir)
  if (prefersReducedMotion()) {
    emit('gone')
    return
  }
  decided.value = dir
  if (dir === 'right') timer = setTimeout(leave, HOLD_MS)
  else leave()
}

function leave() {
  isLeaving.value = true
  timer = setTimeout(() => {
    // The deck may show this same card again (restore), so it cannot stay off screen.
    decided.value = null
    isLeaving.value = false
    emit('gone')
  }, LEAVE_MS)
}

onBeforeUnmount(() => clearTimeout(timer))

// Without halves to line up, in a narrow deck, --halves-gap is where letting go already decides.
const transform = computed(() => {
  if (isLeaving.value) return `translateX(calc(${pull.value === 'left' ? -1 : 1} * (100vw + 100%)))`
  if (pull.value === 'right') return 'translateX(var(--halves-gap))'
  return `translateX(${offsetX.value}px)`
})

const motion = computed(() => {
  if (isLeaving.value) return 'duration-280 ease-[cubic-bezier(.5,0,.9,.6)]'
  if (isDragging.value && pull.value !== 'right') return 'transition-none'
  return 'duration-260 ease-[cubic-bezier(.2,.8,.2,1)]'
})

// From 0 at rest to 1 when letting go already rejects.
const fade = computed(() => {
  if (pull.value) return pull.value === 'left' ? 1 : 0
  return Math.max(0, -offsetX.value / props.threshold)
})

const cardStyle = computed(() => ({
  transform: transform.value,
  // Nothing at rest: an inline value would win over the starting style of a new card.
  opacity: isLeaving.value ? 0 : undefined,
  '--card-color': `color-mix(in srgb, var(--color-lilac-100) ${fade.value * 100}%, var(--color-lilac))`,
}))

defineExpose({
  swipe,
  focus: () => el.value?.focus(),
})
</script>

<template>
  <div
    ref="card"
    data-swipe-card
    :data-pull="pull"
    role="group"
    tabindex="0"
    class="relative flex cursor-grab touch-pan-y flex-col rounded-t-block transition-[transform,opacity] select-none active:cursor-grabbing motion-reduce:transition-none starting:opacity-0 @max-2xs:[--halves-gap:92px] @max-2xs:[--inset:24px]"
    :class="motion"
    :style="cardStyle"
    @dragstart.prevent
  >
    <slot />
    <!-- In white it goes 1 px further down, or a hairline of the card would show under it. -->
    <span
      data-half
      aria-hidden="true"
      class="pointer-events-none absolute left-(--inset) h-(--half) w-[calc(var(--half)*2)] rounded-t-full transition-[background-color] duration-140 motion-reduce:transition-none @max-2xs:hidden"
      :class="pull === 'right' ? 'bottom-0 bg-ink' : '-bottom-px bg-white'"
    />
  </div>
</template>
