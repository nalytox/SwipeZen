<script setup lang="ts">
import { CONTROL, COVER, COVER_LABEL, fieldClasses, labelClasses } from './fieldClasses'
import FieldMessages from './FieldMessages.vue'
import { useFieldIds } from './useFieldIds'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ label: string; error?: string; hint?: string }>()
const model = defineModel<string>({ default: '' })

// Not v-model: with type="number" it would emit a number, and the model is always text.
function onInput(event: Event) {
  if (event.target instanceof HTMLInputElement) model.value = event.target.value
}

const { id, errorId, hintId, describedBy, invalid } = useFieldIds(
  () => props.error,
  () => props.hint,
)
</script>

<template>
  <div :class="fieldClasses(error)">
    <label :for="id" class="pointer-events-none" :class="labelClasses(error)">{{ label }}</label>
    <input
      :id="id"
      :value="model"
      v-bind="$attrs"
      :aria-invalid="invalid"
      :aria-describedby="describedBy"
      class="pr-[18px] placeholder:font-normal placeholder:text-ink-muted"
      :class="[CONTROL, COVER, COVER_LABEL]"
      @input="onInput"
    />
    <FieldMessages :error="error" :hint="hint" :error-id="errorId" :hint-id="hintId" />
  </div>
</template>
