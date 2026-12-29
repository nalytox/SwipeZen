<script setup lang="ts">
import type { PendingOffer } from '@swipzen/shared/candidate'
import type { JobOfferCard } from '@swipzen/shared/common'
import { nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { discardPending, getPending } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import { decisionsSettled } from '../deck/decisions'
import { describePlace } from '../format'
import { isNotFound } from '../profile/profileItems'

const toast = useToast()
const router = useRouter()

const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const pending = ref<PendingOffer[] | null>(null)
const loadError = ref<string | null>(null)
const discarding = ref(new Set<string>())
let lastPressed: string | null = null

const loading = new AbortController()
onBeforeUnmount(() => loading.abort())

async function load() {
  loadError.value = null
  // Without an offer that is still being saved, this list would look empty.
  await decisionsSettled()
  if (loading.signal.aborted) return
  try {
    pending.value = await getPending(loading.signal)
  } catch (error) {
    if (!loading.signal.aborted) loadError.value = apiErrorMessage(error)
  }
}

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void load()
}

// With several on their way, only the last one pressed takes care of a focus that nobody has: a
// button loses it when it is disabled. If the person moved it to another place, it stays there.
function ownsFocus(id: string, card: Element | null | undefined) {
  const active = document.activeElement
  if (card?.contains(active)) return true
  const isLost = !active || active === document.body || active.matches(':disabled')
  return isLost && lastPressed === id
}

async function discard(offer: JobOfferCard, event: MouseEvent) {
  const { id } = offer
  if (discarding.value.has(id)) return
  const button = event.currentTarget as HTMLElement
  const card = button.closest('article')
  const session = currentSession()
  lastPressed = id
  discarding.value.add(id)
  let isGone = true
  try {
    await discardPending(id)
  } catch (error) {
    isGone = isNotFound(error)
    // Another account must not read what this one had in its list.
    if (!isGone && session === currentSession()) {
      toast.show(`No pudimos quitar «${nameOf(offer)}» de la lista. Inténtalo de nuevo.`, 'error')
    }
  }
  const movesFocus = ownsFocus(id, card)
  const list = pending.value ?? []
  const index = list.findIndex(({ offer }) => offer.id === id)
  discarding.value.delete(id)
  if (isGone) pending.value = list.filter(({ offer }) => offer.id !== id)
  if (!movesFocus) return
  await nextTick()
  if (isGone) focusCard(index)
  else button.focus()
}

// On its title and not on its button, where a second Enter would discard it too.
function focusCard(index: number) {
  const titles = root.value?.querySelectorAll<HTMLElement>('article h2')
  const target = titles?.[index] ?? root.value?.querySelector('h1')
  target?.focus()
}

// The same title may be in two companies.
const nameOf = ({ title, companyName }: JobOfferCard) => `${title} de ${companyName}`

// On a narrow screen or with a large text, only as big as its longest word fits. A word too long even
// for that breaks before it gets too small to read.
function titleStyle(title: string, size: '--text-xl' | '--text-lg') {
  return { fontSize: `max(0.75rem, min(var(${size}), (100cqw - 3rem) / ${wordWidth(title)}))` }
}

void load()
</script>

<template>
  <div ref="root" class="w-full max-w-3xl pb-8">
    <PageHeader title="Por completar" description="Te interesaron y todavía no postulas." />

    <ErrorState
      v-if="loadError"
      title="No pudimos cargar tus ofertas"
      :description="loadError"
      @retry="retry"
    />
    <AppSpinner
      v-else-if="!pending"
      size="lg"
      label="Buscando tus ofertas"
      class="w-full justify-center py-12"
    />
    <EmptyState
      v-else-if="pending.length === 0"
      title="Nada por completar"
      description="Las ofertas que te interesen quedan aquí hasta que postules."
    >
      <LinkButton :to="{ name: 'candidate.home' }">Ir a Explorar</LinkButton>
    </EmptyState>
    <ul v-else class="flex flex-col gap-3.5">
      <li v-for="{ offer, isOpen } in pending" :key="offer.id">
        <SplitCard v-if="isOpen" as="article">
          <h2 tabindex="-1" class="text-xl font-bold" :style="titleStyle(offer.title, '--text-xl')">
            {{ offer.title }}
          </h2>
          <p class="mt-3">{{ offer.companyName }}</p>
          <p>{{ describePlace(offer) }}</p>
          <template #actions>
            <AppButton
              variant="secondary"
              :loading="discarding.has(offer.id)"
              :aria-label="`Descartar ${nameOf(offer)}`"
              @click="discard(offer, $event)"
            >
              Descartar
            </AppButton>
            <AppButton
              :disabled="discarding.has(offer.id)"
              :aria-label="`Postular a ${nameOf(offer)}`"
              @click="router.push({ name: 'candidate.apply', params: { id: offer.id } })"
            >
              Postular
            </AppButton>
          </template>
        </SplitCard>
        <SplitCard v-else as="article" tone="soft">
          <h2
            tabindex="-1"
            class="text-lg font-semibold"
            :style="titleStyle(offer.title, '--text-lg')"
          >
            {{ offer.title }}
          </h2>
          <p class="mt-1.25 text-sm text-ink-muted">
            {{ offer.companyName }}. Ya no está disponible.
          </p>
          <template #actions>
            <AppButton
              variant="secondary"
              :loading="discarding.has(offer.id)"
              :aria-label="`Quitar de la lista ${nameOf(offer)}`"
              @click="discard(offer, $event)"
            >
              Quitar de la lista
            </AppButton>
          </template>
        </SplitCard>
      </li>
    </ul>
  </div>
</template>
