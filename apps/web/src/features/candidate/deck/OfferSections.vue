<script setup lang="ts">
import type { JobOfferPublic } from '@swipzen/shared/common'
import { computed } from 'vue'
import AppCard from '../../../components/ui/AppCard.vue'

const props = defineProps<{ offer: JobOfferPublic }>()

const sections = computed(() =>
  [
    { title: 'Qué harás', text: props.offer.sectionResponsibilities },
    { title: 'Qué piden', text: props.offer.sectionExperience },
    { title: 'A quién buscan', text: props.offer.sectionProfile },
    { title: 'Qué ofrecen', text: props.offer.sectionBenefits },
  ].filter(({ text }) => text),
)

const place = computed(() =>
  [props.offer.employer.city, props.offer.employer.country].filter(Boolean).join(', '),
)
</script>

<template>
  <div class="@container flex flex-col gap-8">
    <p class="leading-[1.55] whitespace-pre-line">{{ offer.summary }}</p>
    <!-- Two columns only where each one keeps a comfortable line. -->
    <div class="grid gap-x-13 gap-y-6 @xl:grid-cols-2 @xl:gap-y-10">
      <section v-for="section in sections" :key="section.title" class="min-w-0">
        <h2 class="text-lg font-semibold">{{ section.title }}</h2>
        <p class="mt-2 leading-[1.55] whitespace-pre-line">{{ section.text }}</p>
      </section>
    </div>
    <AppCard v-if="offer.questions.length > 0" as="section" class="px-[24px]!">
      <h2 class="text-lg font-semibold">Te van a preguntar</h2>
      <ul class="mt-3 flex flex-col gap-3">
        <li v-for="question in offer.questions" :key="question.id">{{ question.text }}</li>
      </ul>
    </AppCard>
    <section v-if="offer.employer.description || place">
      <h2 class="text-lg font-semibold">Sobre {{ offer.employer.companyName }}</h2>
      <p v-if="place" class="mt-1 text-sm text-ink-muted">{{ place }}</p>
      <p v-if="offer.employer.description" class="mt-2 leading-[1.55] whitespace-pre-line">
        {{ offer.employer.description }}
      </p>
    </section>
  </div>
</template>
