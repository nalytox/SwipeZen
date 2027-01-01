<script setup lang="ts">
import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { getApplications } from '../../../api/candidate/applications'
import { getOwnProfile, getResumes } from '../../../api/candidate/profile'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import { decisionsInFlight } from '../deck/decisions'
import OfferNotFound from '../deck/OfferNotFound.vue'
import { useOffer } from '../deck/useOffer'
import { fitTitle } from '../fitTitle'
import { isNotFound } from '../profile/profileItems'
import { currentResume, describeMissing } from '../profile/requirements'
import { useApplyDraftStore } from './applyDraft'
import { applyFailure, type ApplyFailure } from './applyFailure'
import ApplyWizard from './ApplyWizard.vue'

const props = defineProps<{ id: string }>()

const OUTCOMES = {
  sent: {
    title: 'Postulación enviada',
    text: 'Tu email y tu teléfono solo se comparten si hay un Match.',
  },
  // Also for one that they withdrew.
  duplicate: { title: 'Ya postulaste', text: 'Solo se puede postular una vez a cada oferta.' },
  unavailable: {
    title: 'Ya no está disponible',
    text: 'Esta oferta ya no está abierta.',
  },
}

const toast = useToast()
const drafts = useApplyDraftStore()
const root = useTemplateRef<HTMLElement>('root')

const { offer, notFound, error: offerError, load: loadOffer } = useOffer(() => props.id)

const candidate = shallowRef<{
  profile: CandidateProfile | null
  resumes: Resume[]
  applications: ApplicationForCandidate[]
} | null>(null)
const candidateError = ref<string | null>(null)
const questionsChanged = ref(false)
// Sent before coming back to this screen.
const isSending = ref(false)
const result = ref<keyof typeof OUTCOMES | null>(null)

let loading = new AbortController()
onBeforeUnmount(() => loading.abort())

async function findProfile(signal: AbortSignal): Promise<CandidateProfile | null> {
  try {
    return await getOwnProfile(signal)
  } catch (error) {
    // D-022: the profile is born with its first save.
    if (isNotFound(error)) return null
    throw error
  }
}

async function findApplications(signal: AbortSignal): Promise<ApplicationForCandidate[]> {
  try {
    return await getApplications(signal)
  } catch {
    // Without the list they can still apply: the API refuses a second one.
    return []
  }
}

async function loadCandidate() {
  loading.abort()
  loading = new AbortController()
  const { signal } = loading
  candidate.value = null
  candidateError.value = null
  const sent = decisionsInFlight().find(
    ({ id, decision }) => id === props.id && decision === 'APPLY',
  )
  isSending.value = sent !== undefined
  try {
    const answer = await sent?.request.then(() => 'sent' as const, applyFailure)
    if (signal.aborted) return
    isSending.value = false
    if (answer === 'sent' || answer === 'duplicate' || answer === 'unavailable') {
      result.value = answer
    }
    const [profile, resumes, applications] = await Promise.all([
      findProfile(signal),
      getResumes(),
      findApplications(signal),
    ])
    if (signal.aborted) return
    candidate.value = { profile, resumes, applications }
    if (hasApplied.value) drafts.open(props.id).remove()
  } catch (error) {
    if (!signal.aborted) candidateError.value = apiErrorMessage(error)
  }
}

// The API sends the CV in use when confirming, which may have changed in another tab.
async function refreshResumes() {
  if (document.visibilityState !== 'visible' || !candidate.value) return
  try {
    const resumes = await getResumes()
    if (candidate.value && currentResume(resumes)) candidate.value = { ...candidate.value, resumes }
  } catch {
    // The one already loaded is still the best answer.
  }
}
document.addEventListener('visibilitychange', refreshResumes)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshResumes))

const loadError = computed(() => offerError.value ?? candidateError.value)
const missing = computed(
  () => candidate.value && describeMissing(candidate.value.profile, candidate.value.resumes),
)
const hasApplied = computed(() =>
  candidate.value?.applications.some(({ jobOffer }) => jobOffer.id === props.id),
)
const outcome = computed(() => result.value ?? (hasApplied.value ? 'duplicate' : null))
const resumeName = computed(() => currentResume(candidate.value?.resumes ?? [])?.originalName ?? '')

// As in the wizard, the sides are in px.
const titleStyle = computed(() => fitTitle(offer.value?.title ?? '', 'var(--text-lg)', '48px'))

const screen = computed(() => {
  if (notFound.value) return 'notFound'
  if (loadError.value) return 'error'
  if (!offer.value || !candidate.value) return 'loading'
  if (outcome.value) return 'outcome'
  return missing.value ? 'missing' : 'wizard'
})

// What had the focus is about to go, so it waits here.
function holdFocus() {
  root.value?.focus()
}

function retry() {
  holdFocus()
  if (offerError.value) void loadOffer()
  if (candidateError.value) void loadCandidate()
}

async function onFailed(failure: Exclude<ApplyFailure, 'unsent'>, message: string) {
  if (failure === 'questions') {
    questionsChanged.value = true
    holdFocus()
    await loadOffer()
  } else if (failure === 'incomplete') {
    holdFocus()
    await loadCandidate()
    // Completed meanwhile, in another tab: without this, nothing would say why it was not sent.
    if (screen.value === 'wizard') toast.show(message, 'error')
  } else {
    result.value = failure
  }
}

watch(
  () => props.id,
  () => {
    result.value = null
    questionsChanged.value = false
    // Again for each offer, because they may have just applied to it.
    void loadCandidate()
  },
  { immediate: true },
)

// The title takes the focus only if nobody has it: the person may have moved it while waiting.
watch(
  screen,
  (current) => {
    if (!['wizard', 'missing', 'outcome'].includes(current)) return
    const active = document.activeElement
    if (active && active !== document.body && active !== root.value) return
    root.value?.querySelector('h1')?.focus()
  },
  { flush: 'post' },
)
</script>

<template>
  <!-- The title takes the focus by itself, also after a reload: an outline there would look like
       something to press. -->
  <div
    ref="root"
    tabindex="-1"
    class="flex w-full max-w-3xl grow flex-col pb-6 focus:outline-none [&_h1]:outline-none"
  >
    <!-- The key drops the answers of the previous offer if only the id in the URL changes. -->
    <ApplyWizard
      v-if="screen === 'wizard' && offer"
      :key="offer.id"
      :offer="offer"
      :resume-name="resumeName"
      :questions-changed="questionsChanged"
      @sent="result = 'sent'"
      @failed="onFailed"
    />

    <template v-else-if="screen === 'missing' && offer">
      <PageHeader title="Antes de postular" />
      <SplitCard class="*:first:px-[24px]!">
        <h2 class="text-lg font-semibold" :style="titleStyle">{{ offer.title }}</h2>
        <p>{{ offer.companyName }}</p>
        <p class="mt-3.5">{{ missing }}</p>
        <template #actions>
          <LinkButton :to="{ name: 'candidate.profile', query: { postular: offer.id } }">
            Ir a Perfil
          </LinkButton>
        </template>
      </SplitCard>
    </template>

    <template v-else-if="screen === 'outcome' && offer && outcome">
      <PageHeader :title="OUTCOMES[outcome].title" />
      <SplitCard class="*:first:px-[24px]!" :tone="outcome === 'sent' ? 'lilac' : 'soft'">
        <h2 class="text-lg font-semibold" :style="titleStyle">{{ offer.title }}</h2>
        <p>{{ offer.companyName }}</p>
        <p class="mt-3.5">{{ OUTCOMES[outcome].text }}</p>
        <template #actions>
          <LinkButton
            v-if="outcome !== 'unavailable'"
            variant="secondary"
            :to="{ name: 'candidate.applications' }"
          >
            Ver postulaciones
          </LinkButton>
          <LinkButton :to="{ name: 'candidate.home', query: $route.query }">
            Ir a Explorar
          </LinkButton>
        </template>
      </SplitCard>
    </template>

    <template v-else>
      <h1 class="sr-only">Postular</h1>
      <OfferNotFound v-if="screen === 'notFound'" class="mt-6.5" />
      <ErrorState
        v-else-if="screen === 'error'"
        class="mt-6.5"
        title="No pudimos cargar tu postulación"
        :description="loadError ?? undefined"
        @retry="retry"
      />
      <AppSpinner
        v-else
        size="lg"
        :label="isSending ? 'Enviando tu postulación' : 'Cargando tu postulación'"
        class="w-full justify-center py-12"
      />
    </template>
  </div>
</template>
