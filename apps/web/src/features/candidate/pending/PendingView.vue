<script setup lang="ts">
import type { PendingOffer } from '@swipzen/shared/candidate'
import type { JobOfferCard } from '@swipzen/shared/common'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getPending } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import { mayHaveArrived } from '../applications/applyFailure'
import { discardOffer, offersBeingSaved } from '../deck/decisions'
import { fitTitle } from '../fitTitle'
import { describePlace } from '../format'
import { isFocusLost } from '../isFocusLost'
import { isNotFound } from '../profile/profileItems'

const toast = useToast()
const router = useRouter()

const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const pending = ref<PendingOffer[] | null>(null)
const loadError = ref<string | null>(null)
let lastPressed: string | null = null

// Every offer that was ever in the list.
const seen = new Set<string>()
const loading = shallowRef<AbortController | null>(null)
onBeforeUnmount(() => loading.value?.abort())

const savingIds = computed(() => offersBeingSaved('RIGHT'))
const discarding = computed(() => new Set(offersBeingSaved('DISCARD')))
// On their way since an earlier visit, whose screen can no longer take them out of the list.
const discardedBefore = discarding.value
const leavingIds = computed(() => [
  ...offersBeingSaved('APPLY'),
  ...[...discarding.value].filter((id) => discardedBefore.has(id)),
])

// It keeps the list on screen: one that is being discarded waits for its own answer, one already
// discarded does not come back, and only the offers that are gone, as after applying, leave.
async function load() {
  loading.value?.abort()
  const controller = new AbortController()
  loading.value = controller
  loadError.value = null
  try {
    const answer = await getPending(controller.signal)
    if (controller.signal.aborted) return
    const added = answer.filter(({ offer }) => !seen.has(offer.id))
    for (const { offer } of added) seen.add(offer.id)
    const latest = new Map(answer.map((item) => [item.offer.id, item]))
    const kept = pending.value?.flatMap((item) =>
      discarding.value.has(item.offer.id) ? item : (latest.get(item.offer.id) ?? []),
    )
    const focused = document.activeElement
    pending.value = [...added, ...(kept ?? [])]
    void nextTick(() => {
      if (focused?.isConnected === false) root.value?.querySelector('h1')?.focus()
    })
  } catch (error) {
    if (controller.signal.aborted) return
    const reason = apiErrorMessage(error)
    if (pending.value?.length) toast.show(`No pudimos actualizar la lista. ${reason}`, 'error')
    else loadError.value = reason
  }
  loading.value = null
}

// Also after one that failed: the API may have saved it without its answer arriving. With an error
// on screen, its own button loads the list.
watch([savingIds, leavingIds], ([saving, leaving], [wasSaving, wasLeaving]) => {
  const hasSaved = wasSaving.some((id) => !saving.includes(id))
  // These only take an offer out: an empty list stays as it is.
  const hasLeft =
    (loading.value || pending.value?.length) && wasLeaving.some((id) => !leaving.includes(id))
  if (!loadError.value && (hasSaved || hasLeft)) void load()
})

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void load()
}

// With several on their way, only the last one pressed takes care of a focus that nobody has: a
// button loses it when it is disabled. If the person moved it to another place, it stays there.
function ownsFocus(id: string, card: Element | null | undefined) {
  if (card?.contains(document.activeElement)) return true
  return isFocusLost() && lastPressed === id
}

async function discard(offer: JobOfferCard, event: MouseEvent) {
  const { id } = offer
  if (discarding.value.has(id)) return
  const button = event.currentTarget as HTMLElement
  const card = button.closest('article')
  const session = currentSession()
  lastPressed = id
  discardedBefore.delete(id)
  let isGone = true
  try {
    await discardOffer(id)
  } catch (error) {
    isGone = isNotFound(error)
    // Another account must not read what this one had in its list.
    if (!isGone && session === currentSession()) {
      const outcome = mayHaveArrived(error) ? 'No sabemos si quitamos' : 'No pudimos quitar'
      // Without its root, the person already left this screen.
      const next = root.value ? 'Inténtalo de nuevo.' : 'Revisa Por completar.'
      toast.show(`${outcome} «${nameOf(offer)}» de la lista. ${next}`, 'error')
    }
  }
  const movesFocus = ownsFocus(id, card)
  const list = pending.value ?? []
  const index = list.findIndex(({ offer }) => offer.id === id)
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
      v-else-if="!pending || (pending.length === 0 && (loading || savingIds.length > 0))"
      size="lg"
      :label="savingIds.length > 0 ? 'Guardando tu decisión' : 'Buscando tus ofertas'"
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
          <h2
            tabindex="-1"
            class="text-xl font-bold"
            :style="fitTitle(offer.title, 'var(--text-xl)', '3rem')"
          >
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
            :style="fitTitle(offer.title, 'var(--text-lg)', '3rem')"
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
