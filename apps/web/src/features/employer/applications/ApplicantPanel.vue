<script setup lang="ts">
import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { formatDay, formatName } from '../format'
import ApplicantSections from './ApplicantSections.vue'
import ResumeButton from './ResumeButton.vue'

defineProps<{ application: ApplicationForEmployer }>()
</script>

<template>
  <section
    :aria-label="`Detalle de ${formatName(application.candidate)}`"
    class="flex flex-col gap-6.5"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
      <p>Postuló el {{ formatDay(application.submittedAt) }}</p>
      <ResumeButton :application="application" />
    </div>
    <ApplicantSections :application="application" />
  </section>
</template>
