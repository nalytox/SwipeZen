<script setup lang="ts">
import type { ApplicationForEmployer } from '@swipzen/shared/common'

defineProps<{ application: ApplicationForEmployer }>()

// Plain dates have no time zone: without UTC, the first day of a month shows as the previous one.
const monthFormat = new Intl.DateTimeFormat('es-419', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function formatPeriod(start: string, end: string | null) {
  const format = (date: string) => monthFormat.format(new Date(date))
  if (!end && new Date(start) > new Date()) return `desde ${format(start)}`
  return `${format(start)} – ${end ? format(end) : 'actualidad'}`
}
</script>

<template>
  <div class="flex flex-col gap-6.5 *:flex *:flex-col *:gap-3">
    <section v-if="application.answers.length > 0">
      <h2 class="text-lg font-semibold">Lo que respondió</h2>
      <dl class="flex flex-col gap-3">
        <div
          v-for="{ questionId, questionText, answer } in application.answers"
          :key="questionId"
          class="flex flex-wrap justify-between gap-x-7 gap-y-1"
        >
          <dt class="flex-1 basis-44 wrap-anywhere">{{ questionText }}</dt>
          <dd class="font-bold">{{ answer ? 'Sí' : 'No' }}</dd>
        </div>
      </dl>
    </section>

    <section>
      <h2 class="text-lg font-semibold">Su carta</h2>
      <p v-if="application.coverLetter" class="max-w-prose leading-[1.55] whitespace-pre-line">
        {{ application.coverLetter }}
      </p>
      <p v-else class="text-ink-muted">No incluyó una carta.</p>
    </section>

    <section>
      <h2 class="text-lg font-semibold">Su perfil</h2>
      <p v-if="application.candidate.bio" class="max-w-prose leading-[1.55] whitespace-pre-line">
        {{ application.candidate.bio }}
      </p>
      <p v-if="application.candidate.skills.length > 0">
        Maneja {{ application.candidate.skills.join(', ') }}.
      </p>
      <p v-if="application.candidate.areaOfInterest" class="text-ink-muted">
        Área de interés: {{ application.candidate.areaOfInterest }}
      </p>
      <p
        v-if="
          !application.candidate.bio &&
          !application.candidate.skills.length &&
          !application.candidate.areaOfInterest
        "
        class="text-ink-muted"
      >
        No agregó una presentación.
      </p>
    </section>

    <section>
      <h2 class="text-lg font-semibold">Experiencia</h2>
      <ul v-if="application.candidate.experiences.length > 0" class="flex flex-col gap-4.5">
        <li v-for="experience in application.candidate.experiences" :key="experience.id">
          <h3 class="font-sans font-semibold">{{ experience.position }}</h3>
          <p class="text-sm text-ink-muted">
            {{ experience.company }},
            {{ formatPeriod(experience.startDate, experience.endDate) }}
          </p>
          <p
            v-if="experience.description"
            class="mt-1 max-w-prose leading-[1.55] whitespace-pre-line"
          >
            {{ experience.description }}
          </p>
        </li>
      </ul>
      <p v-else class="text-ink-muted">No agregó experiencia.</p>
    </section>

    <section>
      <h2 class="text-lg font-semibold">Formación</h2>
      <ul v-if="application.candidate.educations.length > 0" class="flex flex-col gap-4.5">
        <li v-for="education in application.candidate.educations" :key="education.id">
          <h3 class="font-sans font-semibold">{{ education.degree }}</h3>
          <p v-if="education.field">{{ education.field }}</p>
          <p class="text-sm text-ink-muted">
            {{ education.institution }},
            {{ formatPeriod(education.startDate, education.endDate) }}
          </p>
        </li>
      </ul>
      <p v-else class="text-ink-muted">No agregó formación.</p>
    </section>
  </div>
</template>
