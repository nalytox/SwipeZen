<script setup lang="ts">
import type { ApplicationForEmployer, ReviewDecision } from '@swipzen/shared/common'
import { nextTick, useTemplateRef, watch } from 'vue'
import { getApplication, reviewApplication } from '../../../api/employer/applications'
import { ApiRequestError, currentSession } from '../../../api/client'
import SwipeDeck from '../../../components/swipe/SwipeDeck.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { useToast } from '../../../composables/useToast'
import { formatName } from '../format'
import ApplicantCard from './ApplicantCard.vue'
import { reviewFailure } from './reviewFailure'
import { useApplicants } from './useApplicants'

const props = defineProps<{ id: string }>()

const toast = useToast()
const { remaining, jobTitle, hasLoaded, hasMore, notFound, error, retry, markDecided, restore } =
  useApplicants(() => props.id)
const root = useTemplateRef<HTMLElement>('root')

const CLICK_PAUSE_MS = 500
let cardChangedAt = -Infinity

// Also when cards show up where there were none: the click that brought them may be a double one.
watch(
  () => remaining.value.length > 0,
  (hasCards) => {
    if (hasCards) cardChangedAt = performance.now()
  },
)

// A double click or tap must not also act on what comes next, which nobody has seen yet: another
// person to decide on or, after the last one, the link that leaves the screen.
function ignoreQuickClick(event: MouseEvent) {
  if (performance.now() - cardChangedAt >= CLICK_PAUSE_MS) return
  event.stopPropagation()
  // Without the router's handler, a link would reload the page.
  event.preventDefault()
}

// The card leaves at once and the decision is saved behind it, even if the person leaves the screen.
async function decide({ id, candidate }: ApplicationForEmployer, decision: ReviewDecision) {
  cardChangedAt = performance.now()
  markDecided(id)
  // A notice about this person must not show up for whoever signs in meanwhile.
  const session = currentSession()
  try {
    await reviewApplication(id, decision)
  } catch (cause) {
    if (session !== currentSession()) return
    const name = formatName(candidate)
    const { isSettled, notice } = reviewFailure(cause, name)
    if (!isSettled) {
      restore(id)
      // Not just "try again": the card in view is probably someone else's.
      toast.show(`${notice} Si su tarjeta vuelve a aparecer, decide de nuevo.`, 'error')
      return
    }
    const isReviewed = cause instanceof ApiRequestError && cause.code === 'ALREADY_REVIEWED'
    const standing = isReviewed ? await describeStandingAnswer(id, name) : undefined
    if (session === currentSession()) toast.show(standing ?? notice, 'info')
  }
}

// The card is gone, so the notice is the only place to say which answer counts.
async function describeStandingAnswer(id: string, name: string): Promise<string | undefined> {
  try {
    const { status } = await getApplication(id)
    if (status === 'ACCEPTED' || status === 'MATCH') return `Ya habías aceptado a ${name}.`
    if (status === 'REJECTED') return `Ya habías rechazado a ${name}.`
  } catch {
    // The general notice stays.
  }
}

// The button that was pressed is gone with the state that showed it.
async function retryLoad() {
  void retry()
  await nextTick()
  root.value?.querySelector<HTMLElement>('h1')?.focus()
}
</script>

<template>
  <div
    ref="root"
    class="mx-auto flex w-full max-w-[28.5rem] flex-1 flex-col"
    @click.capture="ignoreQuickClick"
  >
    <PageHeader compact title="Postulantes" />
    <!-- Keyed by job, so the card that was leaving does not stay on the next one. -->
    <SwipeDeck
      :key="id"
      :items="remaining"
      :label="jobTitle ? `Postulantes de ${jobTitle}` : 'Postulantes'"
      accept-label="Aceptar"
      reject-label="Rechazar"
      @swipe-left="decide($event, 'REJECT')"
      @swipe-right="decide($event, 'ACCEPT')"
    >
      <template #card="{ item }">
        <ApplicantCard :application="item" />
      </template>
      <!-- Also while it loads: here every state takes the height of the card. -->
      <template #empty>
        <EmptyState
          v-if="notFound"
          title="No encontramos esta oferta"
          description="Puede que ya no exista o que el enlace esté mal."
        >
          <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
        </EmptyState>
        <ErrorState
          v-else-if="error && (!hasLoaded || hasMore)"
          :title="
            hasLoaded ? 'No pudimos cargar más postulantes' : 'No pudimos cargar a tus postulantes'
          "
          :description="error"
          @retry="retryLoad"
        />
        <div v-else-if="!hasLoaded || hasMore" class="flex items-center justify-center py-12">
          <AppSpinner size="lg" label="Buscando postulantes" />
        </div>
        <EmptyState
          v-else
          title="No quedan postulantes por revisar"
          description="Cuando alguien más postule a esta oferta, aparecerá aquí."
        >
          <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
        </EmptyState>
      </template>
    </SwipeDeck>
  </div>
</template>
