<script setup lang="ts">
import type { JobOfferPublic, SwipeDirection } from '@swipzen/shared/common'
import { computed, nextTick, reactive, useTemplateRef } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { currentSession } from '../../../api/client'
import { titleSize, wordWidth, type TitleSize } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useStillHere } from '../applications/useStillHere'
import { describePlace, formatSalary } from '../format'
import { saveDecision } from './decisions'
import OfferNotFound from './OfferNotFound.vue'
import OfferSections from './OfferSections.vue'
import { swipeFailure, type SwipeFailure } from './swipeFailure'
import { useOffer } from './useOffer'

const props = defineProps<{ id: string }>()

const route = useRoute()
const router = useRouter()
const toast = useToast()
const isStillHere = useStillHere()

const { offer, notFound, error, load } = useOffer(() => props.id)
const root = useTemplateRef<HTMLElement>('root')
// By offer, because the screen stays when the address goes from one to another.
const sending = reactive(new Map<string, SwipeDirection>())
const deciding = computed(() => sending.get(props.id))

const TITLE_SIZES: Record<TitleSize, string> = { lg: '2.625rem', md: '2.375rem', sm: '1.875rem' }

// A word too long to fit breaks before it gets too small to read.
const titleStyle = computed(() => {
  const title = offer.value?.title ?? ''
  return {
    fontSize: `max(0.75rem, min(${TITLE_SIZES[titleSize(title)]}, (100cqw - 3rem) / ${wordWidth(title)}))`,
  }
})

// The same rule as the card, which keeps it to itself.
const contract = computed(() => {
  const contractType = offer.value?.contractType ?? ''
  const isAdjective = /^(indefinido|temporal|fijo)$/i.test(contractType)
  return isAdjective ? `Contrato ${contractType.toLowerCase()}` : contractType
})

// The button is about to go, so the focus waits here.
function retry() {
  root.value?.focus()
  void load()
}

// A button loses the focus when it is disabled. If the person moved it meanwhile, it stays there.
function isFocusLost() {
  const active = document.activeElement
  return !active || active === document.body || active.matches(':disabled')
}

async function decide(direction: SwipeDirection, event: MouseEvent) {
  const current = offer.value
  if (!current || sending.has(current.id)) return
  const button = event.currentTarget as HTMLElement
  sending.set(current.id, direction)
  try {
    await sendDecision(current, direction)
  } finally {
    // Only now, because the next screen may take a while to download.
    const movesFocus = isFocusLost()
    sending.delete(current.id)
    await nextTick()
    if (movesFocus) button.focus()
  }
}

async function sendDecision({ id, title }: JobOfferPublic, direction: SwipeDirection) {
  const session = currentSession()
  let kind: SwipeFailure['kind'] | null = null
  let opensWizard = direction === 'RIGHT'
  try {
    await saveDecision(id, direction)
  } catch (cause) {
    // Another account must not read what this one decided.
    if (session !== currentSession()) return
    const failure = swipeFailure(cause, title)
    kind = failure.kind
    // Already decided does not stop them from applying: the application replaces that decision.
    opensWizard &&= kind === 'decided'
    if (!opensWizard) toast.show(failure.notice, kind === 'decided' ? 'info' : 'error')
  }
  if (kind === 'unsaved') return
  const isPending = !kind && direction === 'RIGHT'
  // The person may go somewhere else, or to another offer, while waiting.
  const isHere = await isStillHere()
  if (session !== currentSession()) return
  if (!isHere || props.id !== id) {
    if (isPending) toast.show(`«${title}» quedó en Por completar.`, 'success')
    return
  }
  if (kind === 'profile') {
    const postular = direction === 'RIGHT' ? id : undefined
    await openScreen(
      { name: 'candidate.profile', query: { postular } },
      'No pudimos abrir tu perfil. Inténtalo de nuevo.',
    )
  } else if (opensWizard) {
    // Replaced, so that going back does not open an offer that is already decided.
    await openScreen(
      { name: 'candidate.apply', params: { id }, query: route.query, replace: true },
      isPending
        ? `«${title}» quedó en Por completar, pero no pudimos abrir la postulación. Inténtalo de nuevo.`
        : 'No pudimos abrir la postulación. Inténtalo de nuevo.',
    )
  } else {
    await openScreen(
      { name: 'candidate.home', query: route.query, replace: true },
      'No pudimos abrir Explorar. Inténtalo de nuevo.',
    )
  }
}

// It rejects only when the screen cannot be downloaded, not when another navigation replaces it.
async function openScreen(to: RouteLocationRaw, notice: string) {
  const session = currentSession()
  try {
    await router.push(to)
  } catch {
    if (session === currentSession()) toast.show(notice, 'error')
  }
}
</script>

<template>
  <div ref="root" tabindex="-1" class="w-full max-w-3xl pb-8 focus:outline-none">
    <p v-if="!notFound" class="px-2 pt-6.5 pb-4.5 lg:px-0">
      <RouterLink :to="{ name: 'candidate.home', query: route.query }" class="link">
        Volver a explorar
      </RouterLink>
    </p>
    <h1 v-if="!offer" class="sr-only">Detalle de la oferta</h1>

    <template v-if="offer">
      <SplitCard>
        <p class="font-semibold">{{ offer.companyName }}</p>
        <h1 class="mt-3 mb-4.5 text-3xl font-bold" :style="titleStyle">{{ offer.title }}</h1>
        <!-- Only as big as the amount fits, as in the card. -->
        <p
          class="font-display text-lg text-[length:min(var(--text-lg),(100cqw-3rem)/7)] font-semibold text-balance [word-spacing:0.05em]"
        >
          {{ formatSalary(offer) }}
        </p>
        <p class="mt-1.5">{{ describePlace(offer) }}</p>
        <p>{{ contract }}</p>
        <template #actions>
          <AppButton
            variant="secondary"
            :loading="deciding === 'LEFT'"
            :disabled="deciding === 'RIGHT'"
            @click="decide('LEFT', $event)"
          >
            Descartar
          </AppButton>
          <AppButton
            :loading="deciding === 'RIGHT'"
            :disabled="deciding === 'LEFT'"
            @click="decide('RIGHT', $event)"
          >
            Me interesa
          </AppButton>
        </template>
      </SplitCard>
      <OfferSections :offer="offer" class="px-6 pt-6.5 lg:px-0" />
    </template>
    <OfferNotFound v-else-if="notFound" class="mt-6.5" />
    <ErrorState
      v-else-if="error"
      title="No pudimos cargar la oferta"
      :description="error"
      @retry="retry"
    />
    <div v-else class="flex justify-center py-12">
      <AppSpinner size="lg" label="Cargando la oferta" />
    </div>
  </div>
</template>
