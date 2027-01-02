<script setup lang="ts">
import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { computed } from 'vue'
import { formatDay, formatName, formatPlace } from '../format'
import ApplicantSections from './ApplicantSections.vue'
import ResumeButton from './ResumeButton.vue'

const props = defineProps<{ application: ApplicationForEmployer }>()

// With the region, which the card leaves out.
const place = computed(() => {
  const { city, region, country } = props.application.candidate
  return formatPlace(city, region, country)
})
</script>

<template>
  <section
    :aria-label="`Detalle de ${formatName(application.candidate)}`"
    class="flex flex-col gap-6.5"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
      <div>
        <p v-if="place">{{ place }}</p>
        <p>Postuló el {{ formatDay(application.submittedAt) }}</p>
      </div>
      <ResumeButton :application="application" />
    </div>
    <ApplicantSections :application="application" />
  </section>
</template>
