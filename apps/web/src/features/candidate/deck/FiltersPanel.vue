<script setup lang="ts">
import {
  CONTRACT_TYPES,
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  JOB_CATEGORIES,
  LANGUAGES,
  MODALITIES,
  WORK_SCHEDULES,
  type Modality,
} from '@swipzen/shared/common'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import AppButton from '../../../components/ui/AppButton.vue'
import AppInput from '../../../components/ui/AppInput.vue'
import AppSelect from '../../../components/ui/AppSelect.vue'
import { MODALITY_LABELS } from '../format'
import { CELL_BUTTON } from './cellButton'
import DistanceField from './DistanceField.vue'
import {
  countActive,
  CURRENCIES,
  isOnlyRemote,
  modalityPhrase,
  NO_FILTERS,
  parseSalary,
  toFeedFilters,
  type DeckFilters,
} from './feedFilters'
import { useFeedCount } from './useFeedCount'
import { useIsDesktop } from './useIsDesktop'

const props = defineProps<{
  filters: DeckFilters
  // Each decision that is over leaves one offer less to count.
  decisions: number
}>()

const emit = defineEmits<{ change: [changes: Partial<DeckFilters>]; close: [] }>()

const TYPING_PAUSE_MS = 500

// AppSelect keeps the empty value for its placeholder, which cannot be chosen again.
const ANY = 'cualquiera'
const CURRENCY_OPTIONS = CURRENCIES.map((value) => ({ value, label: value }))

type SelectKey =
  | 'category'
  | 'workSchedule'
  | 'contractType'
  | 'experienceLevel'
  | 'educationLevel'
  | 'published'
  | 'language'

function select<K extends SelectKey>(
  key: K,
  label: string,
  choices: readonly { value: NonNullable<DeckFilters[K]>; label: string }[],
) {
  return { key, label, options: [{ value: ANY, label: 'Cualquiera' }, ...choices] }
}

const asChoices = <T extends string>(values: readonly T[]) =>
  values.map((value) => ({ value, label: value }))

const CATEGORY = select('category', 'Área', asChoices(JOB_CATEGORIES))
const SELECTS = [
  select('workSchedule', 'Jornada', asChoices(WORK_SCHEDULES)),
  select('contractType', 'Contrato', asChoices(CONTRACT_TYPES)),
  select('experienceLevel', 'Experiencia', asChoices(EXPERIENCE_LEVELS)),
  select('educationLevel', 'Estudios', asChoices(EDUCATION_LEVELS)),
  select('published', 'Publicada', [
    { value: 'ayer', label: 'Desde ayer' },
    { value: '3-dias', label: 'Últimos 3 días' },
    { value: 'semana', label: 'Última semana' },
  ]),
  select('language', 'Otro idioma', [
    { value: 'NONE', label: 'No piden' },
    ...asChoices(LANGUAGES),
  ]),
]

const TOGGLES = [
  { key: 'withSalary', label: 'Con sueldo publicado' },
  { key: 'inclusive', label: 'Inclusión laboral' },
  { key: 'hideCurrentEmployer', label: 'Ocultar mi empresa actual' },
] as const

function toggleClasses(isPressed: boolean) {
  return [
    CELL_BUTTON,
    'cursor-pointer',
    isPressed ? 'bg-ink text-white' : 'bg-lilac-50 hover:bg-lilac-100',
  ]
}

// On a desktop the title of Explorar is still in view, above this one.
const isDesktop = useIsDesktop()
const root = useTemplateRef<HTMLElement>('root')
const distanceField = useTemplateRef<InstanceType<typeof DistanceField>>('distanceField')

const count = useFeedCount(
  () => toFeedFilters(props.filters),
  () => props.decisions,
)

const closeLabel = computed(() => {
  if (count.value === null) return 'Ver ofertas'
  if (count.value === 0) {
    return countActive(props.filters) > 0
      ? 'Ninguna oferta con estos filtros'
      : 'Por ahora no hay ofertas'
  }
  return count.value === 1 ? 'Ver 1 oferta' : `Ver ${count.value} ofertas`
})

const currency = computed({
  get: () => props.filters.currency,
  set: (value) => emit('change', { currency: value }),
})
// The value comes from the options of that same filter.
function choose(key: SelectKey, value: string) {
  emit('change', { [key]: value === ANY ? null : value } as Partial<DeckFilters>)
}

function toggleModality(modality: Modality) {
  const { modalities } = props.filters
  emit('change', {
    modalities: MODALITIES.filter((item) => modalities.includes(item) !== (item === modality)),
  })
}

const salaryText = ref(formatSalaryFrom())
const salaryError = ref<string>()
let salaryTimer: ReturnType<typeof setTimeout> | undefined

// Chilean format: thousands with a dot, as parseSalary reads them.
function formatSalaryFrom() {
  return props.filters.salaryFrom?.toLocaleString('es-CL') ?? ''
}

// Only a pause applies it, not leaving the field: that happens while pressing the button below, and
// the page moving at that moment would make the press miss it.
function onSalaryInput() {
  salaryError.value = undefined
  clearTimeout(salaryTimer)
  salaryTimer = setTimeout(applySalary, TYPING_PAUSE_MS)
}

function applySalary() {
  clearTimeout(salaryTimer)
  const parsed = parseSalary(salaryText.value)
  if ('error' in parsed) {
    salaryError.value = parsed.error
    return false
  }
  salaryError.value = undefined
  if (parsed.value !== props.filters.salaryFrom) emit('change', { salaryFrom: parsed.value })
  return true
}

// What was typed stays as it is: the field only changes if the filter did from outside.
watch(
  () => props.filters.salaryFrom,
  (salaryFrom) => {
    const parsed = parseSalary(salaryText.value)
    if ('error' in parsed || parsed.value !== salaryFrom) resetSalary(formatSalaryFrom())
  },
)

function resetSalary(text: string) {
  clearTimeout(salaryTimer)
  salaryText.value = text
  salaryError.value = undefined
}

function clear() {
  resetSalary('')
  distanceField.value?.forgetComuna()
  emit('change', NO_FILTERS)
}

function close() {
  if (count.value === 0) return
  if (applySalary()) emit('close')
  else root.value?.querySelector('input')?.focus()
}

// Going back closes the panel without asking, maybe before the pause of the typing ends.
function typedSalary() {
  const parsed = parseSalary(salaryText.value)
  return 'error' in parsed ? undefined : { salaryFrom: parsed.value }
}

defineExpose({ typedSalary })

onMounted(() => root.value?.querySelector('h1')?.focus())
onBeforeUnmount(() => clearTimeout(salaryTimer))
</script>

<template>
  <section ref="root" aria-label="Filtros">
    <!-- As the compact PageHeader, which has no level to set. The tag stays, because changing it with
         the width would drop the focus. -->
    <header class="@container px-2 pt-6.5 pb-4.5 lg:px-0">
      <div class="flex flex-wrap items-baseline gap-x-4 gap-y-3.5">
        <h1
          :aria-level="isDesktop ? 2 : undefined"
          tabindex="-1"
          class="grow text-2xl outline-none text-[length:min(var(--text-2xl),100cqw/6.5)] font-bold wrap-anywhere"
        >
          Filtros
        </h1>
        <button type="button" class="link-quiet" @click="clear">Limpiar</button>
      </div>
    </header>

    <!-- Room for the button that is fixed below, or it covers the control that Tab reaches. -->
    <div
      class="@container flex flex-col gap-3.5 max-lg:tall:[&_:is(button,input,select)]:scroll-mb-[calc(var(--spacing-menu)+8rem)]"
    >
      <!-- Not before both halves fit, or Remoto goes over the next one. -->
      <div class="grid gap-3.5 @min-[35rem]:grid-cols-2">
        <div role="group" aria-label="Modalidad" class="@container flex flex-col gap-1">
          <div class="grow rounded-t-block bg-lilac-50 px-6 pt-4.5 pb-4">
            <p class="text-xs text-ink-muted" aria-hidden="true">Modalidad</p>
            <p
              class="mt-0.5 font-display text-lg font-semibold lg:mt-1 lg:text-xl lg:font-bold [word-spacing:0.05em]"
            >
              {{ modalityPhrase(filters.modalities) }}
            </p>
          </div>
          <!-- One above the other with a very large text, as in SplitCard. -->
          <div
            class="flex gap-1 *:first:rounded-bl-block *:last:rounded-br-block @max-[15rem]:flex-col @max-[15rem]:*:first:rounded-none @max-[15rem]:*:last:rounded-b-block"
          >
            <button
              v-for="modality in MODALITIES"
              :key="modality"
              type="button"
              :aria-pressed="filters.modalities.includes(modality)"
              :class="toggleClasses(filters.modalities.includes(modality))"
              @click="toggleModality(modality)"
            >
              {{ MODALITY_LABELS[modality] }}
            </button>
          </div>
        </div>

        <DistanceField
          ref="distanceField"
          :distance="filters.distance"
          :only-remote="isOnlyRemote(filters)"
          @change="emit('change', { distance: $event })"
        />
      </div>

      <!-- Not a SplitCard, which would cut the outline of the buttons in its last row. -->
      <div class="flex flex-col gap-1">
        <!-- The inner grids are the rows of a phone. With more room, everything goes in threes. -->
        <div class="gap-x-1 overflow-clip rounded-t-block @lg:grid @lg:grid-cols-3">
          <div class="grid gap-x-1 @min-[16rem]:grid-cols-[1.6fr_1fr] @lg:contents">
            <AppInput
              v-model="salaryText"
              label="Sueldo desde"
              :error="salaryError"
              placeholder="Cualquiera"
              inputmode="numeric"
              autocomplete="off"
              @input="onSalaryInput"
            />
            <AppSelect v-model="currency" label="Moneda" :options="CURRENCY_OPTIONS" />
          </div>
          <AppSelect
            :label="CATEGORY.label"
            :options="CATEGORY.options"
            :model-value="filters.category ?? ANY"
            @update:model-value="choose('category', $event)"
          />
          <div class="grid gap-x-1 @min-[20rem]:grid-cols-2 @lg:contents">
            <AppSelect
              v-for="{ key, label, options } in SELECTS"
              :key="key"
              :label="label"
              :options="options"
              :model-value="filters[key] ?? ANY"
              @update:model-value="choose(key, $event)"
            />
          </div>
        </div>
        <div
          class="grid gap-1 *:last:rounded-b-block @min-[16rem]:grid-cols-2 @min-[16rem]:*:last:col-span-2 @lg:grid-cols-3 @lg:*:first:rounded-bl-block @lg:*:last:col-span-1 @lg:*:last:rounded-bl-none"
        >
          <button
            v-for="{ key, label } in TOGGLES"
            :key="key"
            type="button"
            :aria-pressed="filters[key]"
            :class="toggleClasses(filters[key])"
            @click="emit('change', { [key]: !filters[key] })"
          >
            {{ label }}
          </button>
        </div>
      </div>
    </div>

    <!-- White, because the fields pass under it when it is fixed over the menu. -->
    <div class="bottom-menu z-10 mt-2 bg-white py-2.5 max-lg:tall:sticky">
      <!-- Not disabled, or it would lose the focus and Tab would skip the only sign of no offers. -->
      <AppButton
        class="w-full aria-disabled:pointer-events-none aria-disabled:bg-lilac-50 aria-disabled:text-ink-muted"
        :aria-disabled="count === 0 || undefined"
        @click="close"
        >{{ closeLabel }}</AppButton
      >
      <p class="sr-only" aria-live="polite">{{ count === 0 ? closeLabel : '' }}</p>
    </div>
  </section>
</template>
