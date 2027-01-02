import { computed, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

export type SwipeDirection = 'left' | 'right'

export type UseSwipeOptions = {
  threshold?: MaybeRefOrGetter<number>
  onSwipe: (dir: SwipeDirection) => void
}

export const SWIPE_THRESHOLD = 92
// Below this the gesture is still a click, so links and buttons inside the target keep working.
const DRAG_START_PX = 8

const KEY_DIRECTIONS: Record<string, SwipeDirection> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

// null when the key is not an arrow for the deck. It takes the event, so whoever listens further up
// can skip it by checking defaultPrevented.
export function takeArrowKey(event: KeyboardEvent): SwipeDirection | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null
  const dir = KEY_DIRECTIONS[event.key]
  if (!dir) return null
  event.preventDefault()
  // A held key would keep deciding on the cards that follow.
  return event.repeat ? null : dir
}

// The page is bigger than the screen after a pinch, and one finger moves it sideways to read.
function isZoomedIn() {
  return (window.visualViewport?.scale ?? 1) > 1.01
}

export function useSwipe(target: MaybeRefOrGetter<HTMLElement | null>, options: UseSwipeOptions) {
  const offsetX = ref(0)
  const isDragging = ref(false)
  // What letting go would decide.
  const pull = computed(() => directionOf(offsetX.value))
  let startX = 0
  let activePointerId: number | null = null

  function directionOf(distance: number): SwipeDirection | null {
    if (Math.abs(distance) < toValue(options.threshold ?? SWIPE_THRESHOLD)) return null
    return distance > 0 ? 'right' : 'left'
  }

  function swipe(dir: SwipeDirection) {
    options.onSwipe(dir)
  }

  function reset() {
    activePointerId = null
    isDragging.value = false
    offsetX.value = 0
    window.removeEventListener('pointerdown', onSecondPointer)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
  }

  function onPointerDown(event: PointerEvent) {
    if (activePointerId !== null) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    // Not the primary one while another finger is still down.
    if (event.pointerType === 'touch' && (!event.isPrimary || isZoomedIn())) return

    activePointerId = event.pointerId
    startX = event.clientX
    // On window because the pointer is not captured yet: a fast mouse can leave the target
    // before the drag starts, and its release must still end the gesture.
    window.addEventListener('pointerdown', onSecondPointer)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
  }

  // Two fingers are a pinch, not a decision, also with one of them outside the card.
  function onSecondPointer(event: PointerEvent) {
    if (event.pointerId !== activePointerId) reset()
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return
    // The release can get lost, for example to a context menu; the card must not follow the mouse.
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      reset()
      return
    }
    const distance = event.clientX - startX
    if (!isDragging.value) {
      if (Math.abs(distance) < DRAG_START_PX) return
      isDragging.value = true
      capture(event.pointerId)
    }
    offsetX.value = distance
  }

  // Sends the click that ends a drag to the target, so dragging from a link does not open it. The
  // browser throws NotFoundError when the pointer is no longer active (or the event is synthetic);
  // the drag still works without capture, so that must not abort it.
  function capture(pointerId: number) {
    try {
      toValue(target)?.setPointerCapture(pointerId)
    } catch {
      // Capture is best effort.
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return
    const dir = directionOf(event.clientX - startX)
    reset()
    if (dir) swipe(dir)
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId === activePointerId) reset()
  }

  function onKeyDown(event: KeyboardEvent) {
    // Arrows on a focused child (link, button) belong to that child, not to the card.
    if (event.target !== event.currentTarget) return
    const dir = takeArrowKey(event)
    if (dir) swipe(dir)
  }

  // sync: listeners go on the moment the element exists, not one tick later, so a card that
  // just took focus already reacts to the arrow keys.
  watch(
    () => toValue(target),
    (el, _previous, onCleanup) => {
      if (!el) return
      // The browser keeps vertical scrolling and pinching, and also moves sideways a zoomed page; it
      // fires pointercancel when it takes over.
      const letBrowserMove = () => {
        el.style.touchAction = isZoomedIn() ? 'manipulation' : 'pan-y pinch-zoom'
      }
      letBrowserMove()
      window.visualViewport?.addEventListener('resize', letBrowserMove)
      el.addEventListener('pointerdown', onPointerDown)
      el.addEventListener('keydown', onKeyDown)
      onCleanup(() => {
        window.visualViewport?.removeEventListener('resize', letBrowserMove)
        el.removeEventListener('pointerdown', onPointerDown)
        el.removeEventListener('keydown', onKeyDown)
        reset()
      })
    },
    { immediate: true, flush: 'sync' },
  )

  return { offsetX, isDragging, pull, swipe }
}
