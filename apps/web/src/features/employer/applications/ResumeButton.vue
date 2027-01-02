<script setup lang="ts">
import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { nextTick } from 'vue'
import AppButton from '../../../components/ui/AppButton.vue'
import { useResume } from './useResume'

const props = defineProps<{ application: ApplicationForEmployer }>()

const { isOpening, open } = useResume(() => props.application.id)

async function openResume(event: MouseEvent) {
  const button = event.currentTarget as HTMLElement
  await open(props.application)
  await nextTick()
  // It lost the focus while it was disabled.
  if (document.activeElement === document.body) button.focus({ preventScroll: true })
}
</script>

<template>
  <AppButton variant="ghost" :loading="isOpening" @click="openResume">Ver su CV</AppButton>
</template>
