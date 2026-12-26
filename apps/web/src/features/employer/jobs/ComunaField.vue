<script setup lang="ts">
import { COMUNAS } from '@swipzen/shared/common'
import { useId } from 'vue'
import AppInput from '../../../components/ui/AppInput.vue'
import { findComuna } from './jobForm'

defineProps<{ optional: boolean; error?: string }>()
const comuna = defineModel<string>({ required: true })

const listId = useId()

// Not from the model: if the browser sends "input" and "change" together, it is still the old one.
function onChange(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  const { value } = event.target
  comuna.value = findComuna(value)?.name ?? value
}
</script>

<template>
  <!-- Before the field, because its row gives the last child the padding of the right column. -->
  <datalist :id="listId">
    <option v-for="{ code, name, region } in COMUNAS" :key="code" :value="name">
      {{ region }}
    </option>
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
