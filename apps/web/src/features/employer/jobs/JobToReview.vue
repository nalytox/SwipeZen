<script setup lang="ts">
import type { JobOfferSummary } from '@swipzen/shared/employer'
import { wordWidth } from '../../../components/swipe/titleSize'
import LinkButton from '../../../components/ui/LinkButton.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { describeJob } from '../format'

defineProps<{ job: JobOfferSummary }>()

const MAX_HALVES = 3
</script>

<template>
  <SplitCard
    class="*:first:relative *:first:flex *:first:flex-col *:first:pb-0 lg:*:first:min-h-100 lg:*:first:px-9 lg:*:first:pt-8.5"
  >
    <!-- On a narrow screen or with a large text, only as big as its longest word fits. One that would
         get too small to read breaks instead. -->
    <h2
      class="text-xl text-[length:max(16px,min(var(--text-xl),(100cqw-3rem)/var(--word)))] font-bold lg:max-w-140 lg:text-[length:max(16px,min(2.5rem,min(100cqw-4.5rem,35rem)/var(--word)))] lg:leading-[1.03] lg:tracking-[-0.024em]"
      :style="{ '--word': wordWidth(job.title) }"
    >
      <!-- The whole half opens the offer, so a finger does not have to aim at the title. -->
      <RouterLink
        :to="{ name: 'employer.job.edit', params: { id: job.id } }"
        class="after:absolute after:inset-0 hover:underline"
        >{{ job.title }}</RouterLink
      >
    </h2>
    <p class="mt-2 lg:mt-3.5">{{ describeJob(job) }}</p>

    <div class="mt-auto flex flex-wrap items-end justify-between gap-x-4 pt-8.5">
      <p class="pb-5 font-semibold lg:flex lg:items-end lg:gap-4 lg:pb-7.5 lg:leading-none">
        <span
          class="mb-3.5 block font-display text-[length:min(4.75rem,28cqw)]/[0.8] font-bold tracking-[-0.04em] lg:mb-0 lg:text-[9.75rem]/[0.74] lg:tracking-[-0.05em]"
          >{{ job.counts.PENDING }}</span
        >
        por revisar
      </p>
      <!-- One half per applicant who already said yes. They sit on the cut, where yours goes. -->
      <div class="flex flex-1 basis-30 justify-end gap-1.5 lg:gap-2.5" aria-hidden="true">
        <span
          v-for="half in Math.min(job.counts.PENDING, MAX_HALVES)"
          :key="half"
          class="-mb-px aspect-2/1 max-w-14.5 flex-1 rounded-t-full bg-white lg:max-w-28"
        />
      </div>
    </div>

    <template #actions>
      <LinkButton
        :to="{ name: 'employer.applicants', params: { id: job.id } }"
        class="lg:min-h-18 lg:text-field"
      >
        Revisar postulantes<span class="sr-only"> de {{ job.title }}</span>
      </LinkButton>
    </template>
  </SplitCard>
</template>
