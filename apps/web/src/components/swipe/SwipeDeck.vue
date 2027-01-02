<script setup lang="ts" generic="T extends { id: string }">
import { computed, nextTick, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { SWIPE_THRESHOLD, takeArrowKey, type SwipeDirection } from '../../composables/useSwipe'
import SwipeCard from './SwipeCard.vue'

const props = withDefaults(
  defineProps<{
    items: T[]
    label: string
    acceptLabel?: string
    rejectLabel?: string
    threshold?: number
  }>(),
  { acceptLabel: 'Me interesa', rejectLabel: 'Descartar', threshold: SWIPE_THRESHOLD },
)

const emit = defineEmits<{
  'swipe-left': [item: T]
  'swipe-right': [item: T]
  empty: []
}>()

defineSlots<{
  card(props: { item: T }): unknown
  empty?(): unknown
}>()

// Ids instead of a position, because the screen can add, remove or filter items at any time.
const decided = ref(new Set<string>())
// The decided card stays on top until its exit animation ends.
const leaving = shallowRef<T | null>(null)

// An item that left the list is forgotten, so putting it back shows it again.
watch(
  () => props.items.map((item) => item.id),
  (ids) => {
    const present = new Set(ids)
    for (const id of decided.value) if (!present.has(id)) decided.value.delete(id)
  },
)

const pending = computed(() => props.items.filter((item) => !decided.value.has(item.id)))
const current = computed<T | undefined>(() => leaving.value ?? pending.value[0])

const root = useTemplateRef<HTMLElement>('root')
const card = useTemplateRef<InstanceType<typeof SwipeCard>>('card')
const emptyEl = useTemplateRef<HTMLElement>('emptyEl')
const hintId = useId()
// For screen readers, which otherwise hear nothing about the card that comes after a decision.
const title = ref('')
const announcement = ref('')

function readTitle() {
  title.value = card.value?.$el.querySelector('h1, h2, h3')?.textContent.trim() ?? ''
}
onMounted(readTitle)

const CLICK_PAUSE_MS = 500
let clicksPausedAt = -Infinity
let hasDecided = false

// A double click or tap must not also act on what comes next, which nobody has seen yet: another
// card to decide on or, after the last one, whatever the empty state offers.
function ignoreQuickClick(event: MouseEvent) {
  if (performance.now() - clicksPausedAt >= CLICK_PAUSE_MS) return
  event.stopPropagation()
  // Without the router's handler, a link would reload the page.
  event.preventDefault()
}

// With none in view, a card that comes back lands right under the finger.
watch(
  () => current.value !== undefined,
  (hasCard) => {
    if (hasCard && hasDecided) clicksPausedAt = performance.now()
  },
)

function onCardSwipe(dir: SwipeDirection) {
  const item = current.value
  if (!item) return
  hasDecided = true
  clicksPausedAt = performance.now()
  leaving.value = item
  // Emptied first, so that a card with the same title is announced too.
  announcement.value = ''
  decided.value.add(item.id)
  if (dir === 'right') emit('swipe-right', item)
  else emit('swipe-left', item)
}

function onCardGone() {
  leaving.value = null
  if (pending.value.length === 0) emit('empty')
}

// The previous card unmounts, whether it was decided or the list changed, so focus has to be
// moved by hand to keep arrow keys working.
watch(
  () => current.value?.id,
  async (id) => {
    const focused = document.activeElement
    const content: HTMLElement | null = card.value?.$el ?? emptyEl.value
    const wasOnContent = content?.contains(focused) ?? false
    const wasInDeck = root.value?.contains(focused) ?? false
    await nextTick()
    readTitle()
    announcement.value = ''
    if (id === undefined) {
      if (wasInDeck) emptyEl.value?.focus()
    } else if (wasOnContent) {
      card.value?.focus()
    } else if (hasDecided && title.value) {
      announcement.value = `Tarjeta actual: ${title.value}`
    }
  },
)

// The button starts at --halves-gap and the card jumps there, so they meet at any text size.
const MEASURES =
  '[--half:4.75rem] [--halves-gap:6.25rem] [--inset:1.5rem] [--label:3.75rem] lg:[--half:5.5rem] lg:[--halves-gap:6.875rem] lg:[--inset:2rem] lg:[--label:4.125rem]'
// As tall as the screen allows, until the card has the proportions of the design: 343 x 536.
const MAX_HEIGHT =
  'max-h-[calc(min(100vw-2rem,28.5rem)*536/343+5rem)] lg:max-h-[calc(31.125rem+0.25rem+5.5rem)]'

const USES_ARROWS =
  'input, textarea, select, [role="radio"], [contenteditable]:not([contenteditable="false"])'
const CARD_CONTROLS = '[data-swipe-card] a[href], [data-swipe-card] button'

// Arrows work from anywhere in the deck. The card handles its own, and those arrive here prevented.
function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || !card.value || !(event.target instanceof Element)) return
  if (event.target.closest(`${USES_ARROWS}, ${CARD_CONTROLS}`)) return
  const dir = takeArrowKey(event)
  if (dir) card.value.swipe(dir)
}

// A held Enter clicks a button over and over, and each click would decide another card.
function ignoreRepeat(event: KeyboardEvent) {
  if (event.repeat) event.preventDefault()
}

defineExpose({
  focus: () => card.value?.focus(),
  // Shows a decided item again, for when its decision could not be saved.
  restore: (id: string) => {
    decided.value.delete(id)
  },
})
</script>

<template>
  <section
    ref="root"
    :aria-label="label"
    class="group/deck @container flex min-h-min w-full flex-1 flex-col"
    :class="[MEASURES, MAX_HEIGHT]"
    @keydown="onKeydown"
    @click.capture="ignoreQuickClick"
  >
    <template v-if="current">
      <SwipeCard
        ref="card"
        :key="current.id"
        class="grow basis-0 @max-2xs:[&_a]:scroll-mb-[calc(var(--spacing-menu)+10rem)]"
        :threshold="threshold"
        :aria-label="`${label}: tarjeta actual`"
        :aria-describedby="hintId"
        @swipe="onCardSwipe"
        @gone="onCardGone"
      >
        <slot name="card" :item="current" />
      </SwipeCard>

      <p :id="hintId" class="sr-only">
        <template v-if="title">{{ title }}. </template>Arrastra la tarjeta o usa las flechas:
        derecha para «{{ acceptLabel }}», izquierda para «{{ rejectLabel }}».
      </p>

      <!-- With a very large text the halves do not fit: these are the buttons of a SplitCard,
           in view over the menu. Their height does not grow with the text, to leave room to read.
           With the focus they go over the menu, which would cut its outline. -->
      <div
        class="relative z-10 shrink-0 pt-1 has-focus-visible:z-40 *:cursor-pointer *:scroll-mb-menu *:text-base *:font-semibold *:transition-[background-color] @2xs:grid @2xs:grid-cols-[var(--halves-gap)_auto] @2xs:justify-items-start @2xs:pl-(--inset) @max-2xs:flex @max-2xs:gap-1 @max-2xs:bg-white @max-2xs:max-lg:[@media(min-height:480px)]:sticky @max-2xs:max-lg:[@media(min-height:480px)]:bottom-menu @max-[13rem]:flex-col"
      >
        <button
          type="button"
          data-decision="reject"
          class="decoration-[1.5px] underline-offset-5 group-has-data-[pull=left]/deck:underline @2xs:h-(--label) @2xs:hover:underline @max-2xs:min-h-[60px] @max-2xs:flex-1 @max-2xs:bg-lilac-50 @max-2xs:px-[10px] @max-2xs:hover:bg-lilac-100 @max-2xs:active:bg-lilac @max-2xs:@min-[13rem]:rounded-bl-block"
          @keydown.enter="ignoreRepeat"
          @click="card?.swipe('left')"
        >
          {{ rejectLabel }}
        </button>
        <button
          type="button"
          data-decision="accept"
          class="bg-ink text-white hover:bg-ink/90 active:bg-ink/80 @2xs:h-(--half) @2xs:w-[calc(var(--half)*2)] @2xs:rounded-b-full @2xs:pb-[calc(var(--half)-var(--label))] @max-2xs:min-h-[60px] @max-2xs:flex-[1.7] @max-2xs:rounded-br-block @max-2xs:px-[10px] @max-[13rem]:rounded-bl-block"
          @keydown.enter="ignoreRepeat"
          @click="card?.swipe('right')"
        >
          {{ acceptLabel }}
        </button>
      </div>
    </template>

    <div
      v-else
      ref="emptyEl"
      tabindex="-1"
      class="flex grow scroll-mb-menu flex-col pb-4 *:grow focus:outline-none"
    >
      <slot name="empty" />
    </div>

    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </section>
</template>
