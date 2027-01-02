<script setup lang="ts">
import { DISTANCES_KM } from '@swipzen/shared/candidate'
import { ComunaCodeSchema } from '@swipzen/shared/common'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getOwnProfile } from '../../../api/candidate/profile'
import ComunaSelect from '../../../components/ui/ComunaSelect.vue'
import { comunaName } from '../comunas'
import { CELL_BUTTON } from './cellButton'
import type { DeckFilters } from './feedFilters'

const props = defineProps<{ distance: DeckFilters['distance']; onlyRemote: boolean }>()
const emit = defineEmits<{ change: [distance: DeckFilters['distance']] }>()

// From the nearest to no limit, each with the width of its half circle.
const STEPS = [...DISTANCES_KM, null]
const WIDTHS_REM = [2.625, 3.75, 4.875, 6, 7.125, 8.25]

// undefined while it loads.
const profileComuna = ref<string | null>()
// Only while there is no limit: with one, the comuna is in the address.
const chosenComuna = ref<string | null>(null)
watch(
  () => props.distance,
  (distance) => {
    if (distance) chosenComuna.value = null
  },
)
const comuna = computed(
  () => props.distance?.comunaCode ?? chosenComuna.value ?? profileComuna.value ?? null,
)

const controller = new AbortController()
onBeforeUnmount(() => controller.abort())

async function loadProfileComuna() {
  try {
    const { comunaCode } = await getOwnProfile(controller.signal)
    profileComuna.value = ComunaCodeSchema.safeParse(comunaCode).data ?? null
  } catch {
    // Whatever the reason, it can be chosen here.
    profileComuna.value = null
  }
}
void loadProfileComuna()

const step = computed(() => STEPS.indexOf(props.distance?.km ?? null))
const canMove = computed(() => !props.onlyRemote && comuna.value !== null)
const isNearest = computed(() => !canMove.value || step.value === 0)
const isFarthest = computed(() => !canMove.value || step.value === STEPS.length - 1)

const title = computed(() => {
  if (props.onlyRemote) return 'No aplica'
  return props.distance ? `Hasta ${props.distance.km} km` : 'Sin límite'
})
const place = computed(() => {
  if (props.onlyRemote) return 'en ofertas remotas'
  return props.distance ? `de ${comunaName(props.distance.comunaCode)}` : 'desde cualquier comuna'
})
const circleWidth = computed(() => (props.onlyRemote ? '0' : `${WIDTHS_REM[step.value]}rem`))

function move(by: 1 | -1) {
  if (by === 1 ? isFarthest.value : isNearest.value) return
  const km = STEPS[step.value + by]
  if (!km) chosenComuna.value = comuna.value
  emit('change', km && comuna.value ? { km, comunaCode: comuna.value } : null)
}

function chooseComuna(code: string) {
  if (props.distance) emit('change', { ...props.distance, comunaCode: code })
  else chosenComuna.value = code
}

// Not `disabled`: the button that was just pressed would lose the focus at the last step.
function buttonClasses(isOff: boolean) {
  return [
    CELL_BUTTON,
    'bg-lilac-50',
    isOff ? 'cursor-default text-ink-muted' : 'cursor-pointer hover:bg-lilac-100 active:bg-lilac',
  ]
}

defineExpose({
  forgetComuna: () => {
    chosenComuna.value = null
  },
})
</script>

<template>
  <div role="group" aria-label="Distancia" class="@container flex flex-col gap-1">
    <!-- The padding below is the room of the largest half circle, so that it never reaches the text. -->
    <div
      class="relative grow rounded-t-block px-6 pt-4.5 pb-20 lg:pb-17"
      :class="onlyRemote ? 'bg-lilac-50' : 'bg-lilac'"
    >
      <p class="text-xs" aria-hidden="true">Distancia</p>
      <div aria-live="polite" aria-atomic="true">
        <p class="mt-1 font-display text-xl font-bold [word-spacing:0.05em]">{{ title }}</p>
        <p class="mt-1">{{ place }}</p>
      </div>
      <span
        aria-hidden="true"
        class="absolute right-6 -bottom-px aspect-2/1 max-w-[calc(100%-3rem)] rounded-t-full bg-white transition-[width] duration-240 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
        :style="{ width: circleWidth }"
      />
    </div>
    <ComunaSelect
      v-if="profileComuna === null && !onlyRemote"
      :model-value="comuna ?? ''"
      label="Tu comuna"
      @update:model-value="chooseComuna"
    />
    <div
      class="flex gap-1 *:first:rounded-bl-block *:last:rounded-br-block @max-[13rem]:flex-col @max-[13rem]:*:first:rounded-none @max-[13rem]:*:last:rounded-b-block"
    >
      <button
        type="button"
        :aria-disabled="isNearest || undefined"
        :class="buttonClasses(isNearest)"
        @click="move(-1)"
      >
        Más cerca
      </button>
      <button
        type="button"
        :aria-disabled="isFarthest || undefined"
        :class="buttonClasses(isFarthest)"
        @click="move(1)"
      >
        Más lejos
      </button>
    </div>
  </div>
</template>
