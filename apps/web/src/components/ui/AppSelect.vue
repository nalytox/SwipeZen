<script setup lang="ts">
import { computed } from 'vue'
import { wordWidth } from '../swipe/titleSize'
import { fieldClasses, labelClasses } from './fieldClasses'
import FieldMessages from './FieldMessages.vue'
import { useFieldIds } from './useFieldIds'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    label: string
    options: { value: string; label: string }[]
    error?: string
    hint?: string
    placeholder?: string
  }>(),
  { error: undefined, hint: undefined, placeholder: 'Selecciona una opción' },
)
const model = defineModel<string>({ default: '' })

const { id, errorId, hintId, describedBy, invalid } = useFieldIds(
  () => props.error,
  () => props.hint,
)

const shown = computed(() => {
  if (model.value === '') return props.placeholder
  return props.options.find(({ value }) => value === model.value)?.label ?? ''
})
// A bit wider than the title font, which is the one wordWidth knows.
const word = computed(() => 1.08 * wordWidth(shown.value))
</script>

<template>
  <div class="relative" :class="fieldClasses(error)">
    <label :for="id" :class="labelClasses(error)">{{ label }}</label>
    <!-- A select cuts what does not fit in one line. This text wraps, and the select goes on top
         without showing. Its longest word shrinks a little before it breaks. -->
    <div class="@container relative text-field font-medium has-[+select:disabled]:opacity-60">
      <span
        aria-hidden="true"
        class="block min-h-[1lh] pr-4.5 leading-[calc(var(--text-field)*1.35)] text-[length:max(14px,min(var(--text-field),(100cqw-1.125rem)/var(--word)))]"
        :style="{ '--word': word }"
        >{{ shown }}</span
      >
      <svg
        viewBox="0 0 12 6"
        class="absolute right-0 bottom-2 w-3 fill-ink"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M0 0h12A6 6 0 0 1 0 0z" />
      </svg>
    </div>
    <select
      :id="id"
      v-model="model"
      v-bind="$attrs"
      :aria-invalid="invalid"
      :aria-describedby="describedBy"
      class="absolute inset-0 size-full cursor-pointer text-field text-ink opacity-0 disabled:cursor-not-allowed"
    >
      <!-- Only while nothing is chosen: the options may have their own "Cualquiera". -->
      <option v-if="model === ''" value="" disabled>{{ placeholder }}</option>
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <FieldMessages :error="error" :hint="hint" :error-id="errorId" :hint-id="hintId" />
  </div>
</template>
