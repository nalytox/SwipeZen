<script setup lang="ts">
import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { computed } from 'vue'
import CardFace from '../../../components/swipe/CardFace.vue'
import { formatName, formatPlace } from '../format'

const props = defineProps<{ application: ApplicationForEmployer }>()

const candidate = computed(() => props.application.candidate)
const name = computed(() => formatName(candidate.value))
const place = computed(() => formatPlace(candidate.value.city, candidate.value.country))
</script>

<template>
  <CardFace
    :title="name"
    :eyebrow="candidate.profession"
    :summary="candidate.bio"
    :to="{ name: 'employer.application', params: { id: application.id } }"
  >
    <template #after>
      <!-- There can be twenty. The detail has them all. -->
      <p v-if="candidate.skills.length > 0" class="mt-4.5 line-clamp-2 shrink-0">
        {{ candidate.skills.join(', ') }}
      </p>
      <p v-if="place" class="mt-4.5">{{ place }}</p>
    </template>
  </CardFace>
</template>
