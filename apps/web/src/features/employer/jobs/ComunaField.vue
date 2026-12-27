<script setup lang="ts">
import { COMUNAS } from '@swipzen/shared/common'
import { useId } from 'vue'
import AppInput from '../../../components/ui/AppInput.vue'
import { comunaText, findComuna } from './jobForm'

defineProps<{ optional: boolean; error?: string }>()
const comuna = defineModel<string>({ required: true })

const listId = useId()

// Not from the model: if the browser sends "input" and "change" together, it is still the old one.
function onChange(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  const { value } = event.target
  comuna.value = comunaText(findComuna(value)) || value
}
</script>

<template>
  <!-- Before the field, because its row gives the last child the padding of the right column. -->
  <datalist :id="listId">
    <!-- All in the value: Firefox shows and filters only the label, when there is one. -->
    <option v-for="item in COMUNAS" :key="item.code" :value="comunaText(item)" />
  </datalist>
  <AppInput
    v-model="comuna"
    :label="optional ? 'Comuna' : 'Comuna *'"
    :list="listId"
    :required="!optional"
    :hint="optional ? 'Opcional en un trabajo remoto.' : undefined"
    :error="error"
    class="pr-2.5! text-ellipsis [&::-webkit-calendar-picker-indicator]:hidden!"
    @change="onChange"
  />
</template>
