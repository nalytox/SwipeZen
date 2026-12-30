<script setup lang="ts">
import { CONTROL, COVER, fieldClasses, labelClasses } from './fieldClasses'
import FieldMessages from './FieldMessages.vue'
import { useFieldIds } from './useFieldIds'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{ label: string; error?: string; hint?: string; rows?: number }>(),
  { error: undefined, hint: undefined, rows: 4 },
)
const model = defineModel<string>({ default: '' })

const { id, errorId, hintId, describedBy, invalid } = useFieldIds(
  () => props.error,
  () => props.hint,
)

// With Tab, Chrome only brings the line of the caret into view, and the fixed menu can cover it.
function showWhole(event: KeyboardEvent) {
  if (event.target instanceof HTMLElement) event.target.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <div :class="fieldClasses(error)">
    <label :for="id" :class="labelClasses(error)">{{ label }}</label>
    <textarea
      :id="id"
      v-model="model"
      v-bind="$attrs"
      :rows="rows"
      :aria-invalid="invalid"
      :aria-describedby="describedBy"
      class="resize-y pr-[18px] placeholder:font-normal placeholder:text-ink-muted"
      :class="[CONTROL, COVER]"
      @keyup.tab="showWhole"
    />
    <FieldMessages :error="error" :hint="hint" :error-id="errorId" :hint-id="hintId" />
  </div>
</template>
