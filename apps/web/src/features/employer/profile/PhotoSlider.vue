<script setup lang="ts">
import type { ImageShape } from '@swipzen/shared/common'
import { computed, useTemplateRef } from 'vue'
import { cropArea, type Size } from './imageCrop'

const props = defineProps<{
  src: string
  photo: Size
  shape: ImageShape
  axis: 'x' | 'y'
  disabled: boolean
}>()
// From 0 (left or top) to 1 (right or bottom).
const position = defineModel<number>({ required: true })
const percent = computed(() => Math.round(position.value * 100))

// Below this, in any direction, the finger is still touching a point.
const DRAG_START_PX = 8

const STEPS: Record<string, number> = {
  ArrowLeft: -0.05,
  ArrowUp: -0.05,
  ArrowRight: 0.05,
  ArrowDown: 0.05,
  Home: -1,
  End: 1,
}

const frame = useTemplateRef<HTMLElement>('frame')
let drag: { pointerId: number; x: number; y: number; from: number; moved: boolean } | null = null

function moveTo(target: number) {
  position.value = Math.min(1, Math.max(0, target))
}

function onKeydown(event: KeyboardEvent) {
  const step = STEPS[event.key]
  if (!step || props.disabled) return
  event.preventDefault()
  moveTo(position.value + step)
}

// In px of the screen: the center of the frame, and how much of the photo is left outside it.
function measure(el: HTMLElement) {
  const box = el.getBoundingClientRect()
  const area = cropArea(props.photo, props.shape, 0)
  return props.axis === 'x'
    ? { center: box.x + box.width / 2, spare: (props.photo.width / area.width - 1) * box.width }
    : { center: box.y + box.height / 2, spare: (props.photo.height / area.height - 1) * box.height }
}

function onPointerDown(event: PointerEvent) {
  const { pointerId, button, clientX: x, clientY: y } = event
  if (props.disabled || button !== 0 || (drag && drag.pointerId !== pointerId)) return
  frame.value?.setPointerCapture(pointerId)
  drag = { pointerId, x, y, from: position.value, moved: false }
}

function onPointerMove(event: PointerEvent) {
  if (!frame.value || drag?.pointerId !== event.pointerId) return
  // The release can get lost, for example to a context menu.
  if (event.buttons === 0) {
    drag = null
    return
  }
  const x = event.clientX - drag.x
  const y = event.clientY - drag.y
  drag.moved ||= Math.hypot(x, y) >= DRAG_START_PX
  // The photo follows the finger, so the frame goes over it the other way.
  if (drag.moved) moveTo(drag.from - { x, y }[props.axis] / measure(frame.value).spare)
}

function onPointerUp(event: PointerEvent) {
  if (!frame.value || drag?.pointerId !== event.pointerId) return
  if (!drag.moved) {
    const { center, spare } = measure(frame.value)
    const touched = props.axis === 'x' ? event.clientX : event.clientY
    moveTo(drag.from + (touched - center) / spare)
  }
  drag = null
}

function onPointerCancel(event: PointerEvent) {
  if (drag?.pointerId === event.pointerId) drag = null
}
</script>

<template>
  <!-- Raised with the focus, or the cell below would cover part of its outline. -->
  <div
    ref="frame"
    role="slider"
    tabindex="0"
    aria-label="Encuadre"
    :aria-orientation="axis === 'x' ? 'horizontal' : 'vertical'"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
    :aria-valuetext="`${percent} % desde ${axis === 'x' ? 'la izquierda' : 'arriba'}`"
    :aria-disabled="disabled"
    class="relative cursor-grab touch-none overflow-clip bg-white select-none focus-visible:z-10 active:cursor-grabbing"
    @keydown.exact="onKeydown"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
  >
    <img
      :src="src"
      alt=""
      class="pointer-events-none absolute inset-0 size-full object-cover"
      :style="{ objectPosition: `${position * 100}% ${position * 100}%` }"
    />
  </div>
</template>
