<script setup lang="ts">
import { computed } from 'vue'
import { COMUNA_OPTIONS } from '../../features/candidate/comunas'
import AppSelect from './AppSelect.vue'

const props = defineProps<{ label: string; optional?: boolean; error?: string; hint?: string }>()
// The code, or '' without one.
const model = defineModel<string>({ required: true })

const options = computed(() =>
  props.optional ? [{ value: '', label: 'Sin especificar' }, ...COMUNA_OPTIONS] : COMUNA_OPTIONS,
)
</script>

<template>
  <AppSelect
    v-model="model"
    :label="label"
    :options="options"
    placeholder="Elige una comuna"
    :error="error"
    :hint="hint"
  />
</template>
