<script setup lang="ts">
import type {
  ApplicationForEmployer,
  ApplicationStatus,
  ReviewDecision,
} from '@swipzen/shared/common'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { reviewApplication } from '../../../api/employer/applications'
import { currentSession } from '../../../api/client'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import StatusLine from '../../../components/ui/StatusLine.vue'
import { useToast } from '../../../composables/useToast'
import { formatDay, formatName, formatPlace } from '../format'
import { reviewFailure } from './reviewFailure'
import { useApplication } from './useApplication'
import { useResume } from './useResume'

// D-008: after a rejection or a withdrawal the employer can no longer see the CV.
const RESUME_STATUSES: ApplicationStatus[] = ['PENDING', 'ACCEPTED', 'MATCH']

const props = defineProps<{ id: string }>()

const { show } = useToast()
const route = useRoute()

const { application, notFound, error, load, replace } = useApplication(() => props.id)
const { isOpening, open: openFile } = useResume(() => props.id)
const root = useTemplateRef<HTMLElement>('root')
const name = computed(() => (application.value ? formatName(application.value.candidate) : ''))

// By application: the person may move to another one while a decision is on its way.
const saving = ref(new Map<string, ReviewDecision>())
const savingDecision = computed(() => saving.value.get(props.id))

// On a narrow screen or with a large text, only as big as its longest word fits. One that would get
// too small to read breaks instead.
const nameStyle = computed(() => ({
  fontSize: `max(16px, min(2.625rem, (100cqw - 3rem) / ${wordWidth(name.value)}))`,
}))

// With the offer that was chosen there, which is the one of this application.
const matchesLocation = computed(() => {
  const id = application.value?.jobOffer.id
  return { name: 'employer.matches', query: route.query.oferta === id ? { oferta: id } : {} }
})

let retriedAt = -Infinity

// The button is about to go, so the focus waits here.
function retry() {
  retriedAt = performance.now()
  root.value?.focus()
  void load()
}

async function openResume(current: ApplicationForEmployer, event: MouseEvent) {
  const button = event.currentTarget as HTMLElement
  await openFile(current)
  await nextTick()
  // It lost the focus while it was disabled.
  if (document.activeElement === document.body) button.focus({ preventScroll: true })
}

// A button loses the focus when it is disabled. If the person moved it meanwhile, it stays there.
function isFocusLost() {
  const active = document.activeElement
  return !active || active === document.body || active.matches(':disabled')
}

// The name comes in place of the loading title, which takes the focus away with it. This runs before
// the screen changes, and without it a screen reader would not say who it is.
watch(application, async () => {
  const movesFocus = document.activeElement === root.value?.querySelector('h1')
  if (!movesFocus) return
  await nextTick()
  root.value?.querySelector<HTMLElement>('h1')?.focus()
})

async function review(
  current: ApplicationForEmployer,
  decision: ReviewDecision,
  event: MouseEvent,
) {
  const { id } = current
  // The second click of a double click on «Reintentar» can land on a button nobody has seen.
  if (saving.value.has(id) || performance.now() - retriedAt < 500) return
  const button = event.currentTarget as HTMLElement
  saving.value.set(id, decision)
  // A notice about this person must not show up for whoever signs in meanwhile.
  const session = currentSession()
  try {
    const updated = await reviewApplication(id, decision)
    if (session !== currentSession()) return
    const movesFocus = props.id === id && isFocusLost()
    replace(updated)
    const verb = decision === 'ACCEPT' ? 'Aceptaste' : 'Rechazaste'
    show(`${verb} a ${formatName(current.candidate)}.`, 'success')
    await nextTick()
    // The buttons are gone.
    if (movesFocus) root.value?.querySelector<HTMLElement>('h1')?.focus()
  } catch (cause) {
    if (session !== currentSession()) return
    const { isSettled, notice } = reviewFailure(cause, formatName(current.candidate))
    const isInView = root.value && props.id === id
    if (isSettled) show(notice, 'info')
    else show(isInView ? `${notice} Inténtalo de nuevo.` : notice, 'error')
    if (!isInView) return
    const movesFocus = isFocusLost()
    if (isSettled) {
      if (movesFocus) root.value.focus()
      await load()
    } else {
      saving.value.delete(id)
      await nextTick()
      if (movesFocus) button.focus()
    }
  } finally {
    saving.value.delete(id)
  }
}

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
  <div ref="root" tabindex="-1" class="pb-8 focus:outline-none">
    <template v-if="application">
      <p class="px-2 pt-6.5 pb-4.5 lg:px-0 lg:pb-7.5">
        <!-- The deck only has who is still to be reviewed. -->
        <RouterLink v-if="application.status === 'MATCH'" :to="matchesLocation" class="link">
          Volver a Matches
        </RouterLink>
        <RouterLink
          v-else
          :to="{ name: 'employer.applicants', params: { id: application.jobOffer.id } }"
          class="link"
        >
          Volver a postulantes
        </RouterLink>
      </p>

      <div class="lg:grid lg:grid-cols-[28.5rem_minmax(0,1fr)] lg:items-start lg:gap-20">
        <div>
          <SplitCard>
            <p v-if="application.candidate.profession" class="font-semibold">
              {{ application.candidate.profession }}
            </p>
            <h1
              tabindex="-1"
              class="mt-3 mb-3.5 text-3xl/[0.98] font-bold tracking-[-0.027em]"
              :style="nameStyle"
            >
              {{ name }}
            </h1>
            <p>
              {{
                formatPlace(
                  application.candidate.city,
                  application.candidate.region,
                  application.candidate.country,
                )
              }}
            </p>
            <p>
              Postuló a {{ application.jobOffer.title }} el {{ formatDay(application.submittedAt) }}
            </p>
            <p v-if="RESUME_STATUSES.includes(application.status)" class="mt-5.5">
              <AppButton
                variant="ghost"
                :loading="isOpening"
                @click="openResume(application, $event)"
              >
                Ver su CV
              </AppButton>
            </p>
            <template v-if="application.status === 'PENDING'" #actions>
              <AppButton
                variant="secondary"
                :loading="savingDecision === 'REJECT'"
                :disabled="savingDecision !== undefined"
                @click="review(application, 'REJECT', $event)"
              >
                Rechazar
              </AppButton>
              <AppButton
                :loading="savingDecision === 'ACCEPT'"
                :disabled="savingDecision !== undefined"
                @click="review(application, 'ACCEPT', $event)"
              >
                Aceptar
              </AppButton>
            </template>
          </SplitCard>
          <StatusLine
            v-if="application.status !== 'PENDING'"
            :status="application.status"
            :name="name"
            audience="EMPLOYER"
            class="px-6 pt-4.5 wrap-anywhere"
          />
        </div>

        <div class="flex flex-col gap-6.5 px-6 pt-6.5 *:flex *:flex-col *:gap-3 lg:px-0 lg:pt-6">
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
            <p
              v-if="application.coverLetter"
              class="max-w-prose leading-[1.55] whitespace-pre-line"
            >
              {{ application.coverLetter }}
            </p>
            <p v-else class="text-ink-muted">No incluyó una carta.</p>
          </section>

          <section>
            <h2 class="text-lg font-semibold">Su perfil</h2>
            <p
              v-if="application.candidate.bio"
              class="max-w-prose leading-[1.55] whitespace-pre-line"
            >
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
      </div>
    </template>

    <div v-else class="max-w-3xl">
      <PageHeader title="Postulación" />
      <EmptyState
        v-if="notFound"
        title="No encontramos esta postulación"
        description="Puede que ya no exista o que el enlace esté mal."
      >
        <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
      </EmptyState>
      <ErrorState
        v-else-if="error"
        title="No pudimos cargar la postulación"
        :description="error"
        @retry="retry"
      />
      <div v-else class="flex justify-center py-12">
        <AppSpinner size="lg" label="Cargando la postulación" />
      </div>
    </div>
  </div>
</template>
