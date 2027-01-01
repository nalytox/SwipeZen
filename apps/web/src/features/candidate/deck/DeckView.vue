<script setup lang="ts">
import type { JobOfferCard, SwipeDirection } from '@swipzen/shared/common'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { currentSession, fileUrl } from '../../../api/client'
import SwipeDeck from '../../../components/swipe/SwipeDeck.vue'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { useToast } from '../../../composables/useToast'
import { useStillHere } from '../applications/useStillHere'
import { countActive, NO_FILTERS, toFeedFilters } from './feedFilters'
import FiltersPanel from './FiltersPanel.vue'
import OfferCard from './OfferCard.vue'
import OfferPanel from './OfferPanel.vue'
import { swipeFailure } from './swipeFailure'
import { useFeed } from './useFeed'
import { useFilterRoute } from './useFilterRoute'
import { useHasRoomForImage } from './useHasRoomForImage'
import { useIsDesktop } from './useIsDesktop'

const router = useRouter()
const toast = useToast()
const isStillHere = useStillHere()
const isDesktop = useIsDesktop()

const filtersPanel = useTemplateRef<InstanceType<typeof FiltersPanel>>('filtersPanel')
const { filters, isOpen, openLocation, offerLocation, update, close } = useFilterRoute(() =>
  filtersPanel.value?.typedSalary(),
)
const { remaining, hasOffers, hasLoaded, hasMore, error, top, retry, decide, restore } = useFeed(
  computed(() => toFeedFilters(filters.value)),
)

const hasRoomForImage = useHasRoomForImage()
// Held here, because the browser may drop an image that nobody keeps and ask for it again.
const nextImages = shallowRef<HTMLImageElement[]>([])

// So that the next cards do not arrive with a blank where their image goes.
watch(
  () =>
    hasRoomForImage.value
      ? remaining.value.slice(1, 3).flatMap(({ companyImageFileId }) => companyImageFileId ?? [])
      : [],
  (ids) => {
    nextImages.value = ids.map((id) => {
      const image = new Image()
      image.src = fileUrl(id)
      return image
    })
  },
  { immediate: true },
)

// On a phone the detail is another screen, and the filters take its place on a desktop.
const hasDetailBeside = computed(() => isDesktop.value && !isOpen.value)

const activeCount = computed(() => countActive(filters.value))
const filtersLabel = computed(() => {
  if (activeCount.value === 0) return 'Filtros'
  return activeCount.value === 1 ? '1 filtro' : `${activeCount.value} filtros`
})

const deckColumn = useTemplateRef<HTMLElement>('deckColumn')
const settledDecisions = ref(0)
// The API may have saved one of these without its answer arriving.
const unsaved = new Map<string, Set<SwipeDirection>>()
let sentToProfile = false

async function onSwipe(offer: JobOfferCard, direction: SwipeDirection) {
  const session = currentSession()
  try {
    await decide(offer.id, direction)
    settledDecisions.value++
  } catch (cause) {
    // Another account must not read what this one decided.
    if (session !== currentSession()) return
    const { kind, notice } = swipeFailure(
      cause,
      offer.title,
      'Si vuelve a aparecer, decide de nuevo.',
    )
    if (kind === 'profile' || kind === 'unsaved') {
      restore(offer.id)
    } else {
      settledDecisions.value++
    }
    if (kind === 'unsaved') {
      unsaved.set(offer.id, (unsaved.get(offer.id) ?? new Set()).add(direction))
    }
    if (kind === 'profile') {
      await sendToProfile(notice)
    } else if (kind !== 'decided') {
      toast.show(notice, 'error')
    } else if (unsaved.get(offer.id)?.has(direction === 'LEFT' ? 'RIGHT' : 'LEFT')) {
      toast.show(`Ya había una decisión guardada sobre «${offer.title}» y no se cambió.`)
    }
  }
}

async function sendToProfile(notice: string) {
  // Someone quick may have decided on several cards before the first answer.
  if (sentToProfile) return
  sentToProfile = true
  toast.show(notice, 'error')
  if (!(await isStillHere())) return
  const failure = await router.push({ name: 'candidate.profile' }).catch((error: unknown) => error)
  if (failure) sentToProfile = false
}

async function focusIn(selector: string) {
  await nextTick()
  deckColumn.value?.querySelector<HTMLElement>(selector)?.focus()
}

// The button that was pressed is gone with the state that showed it.
function clearFilters() {
  void update(NO_FILTERS)
  void focusIn('h1')
}

function retryLoad() {
  void retry()
  void focusIn('h1')
}

watch(isOpen, (open) => {
  if (!open) void focusIn('header a')
})
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-[28.5rem] flex-1 flex-col lg:grid lg:max-w-none lg:grid-cols-[minmax(0,min(28.5rem,50%))_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-20"
  >
    <!-- On a phone the filters take the whole screen. The deck stays mounted behind them, with its
         decisions on their way. -->
    <div
      ref="deckColumn"
      class="flex min-w-0 flex-1 flex-col lg:row-span-2 lg:grid lg:grid-rows-subgrid"
      :class="{ 'max-lg:hidden': isOpen }"
    >
      <PageHeader title="Ofertas para ti" compact>
        <!-- Every address of this screen counts as the current page. -->
        <RouterLink :to="openLocation" class="link" aria-current-value="false">
          {{ filtersLabel }}
        </RouterLink>
      </PageHeader>

      <SwipeDeck
        :items="remaining"
        label="Ofertas"
        @swipe-left="onSwipe($event, 'LEFT')"
        @swipe-right="onSwipe($event, 'RIGHT')"
      >
        <template #card="{ item }">
          <OfferCard :offer="item" :to="hasDetailBeside ? undefined : offerLocation(item.id)" />
        </template>
        <!-- Also while it loads: here every state takes the height of the card. -->
        <template #empty>
          <ErrorState
            v-if="error && (!hasLoaded || hasMore)"
            :title="hasLoaded ? 'No pudimos cargar más ofertas' : 'No pudimos cargar las ofertas'"
            :description="error"
            @retry="retryLoad"
          />
          <div v-else-if="!hasLoaded || hasMore" class="flex items-center justify-center py-12">
            <AppSpinner size="lg" label="Buscando ofertas" />
          </div>
          <EmptyState
            v-else-if="activeCount > 0 && !hasOffers"
            title="Nada con estos filtros"
            description="Quita alguno y verás más ofertas."
          >
            <LinkButton
              v-if="!isOpen"
              :to="openLocation"
              variant="secondary"
              aria-current-value="false"
            >
              Cambiar filtros
            </LinkButton>
            <AppButton @click="clearFilters">Quitar filtros</AppButton>
          </EmptyState>
          <EmptyState
            v-else
            title="Por ahora es todo"
            description="Cuando se publique una oferta nueva, la verás aquí."
          />
        </template>
      </SwipeDeck>
    </div>

    <FiltersPanel
      v-if="isOpen"
      ref="filtersPanel"
      class="min-w-0 lg:row-span-2"
      :filters="filters"
      :decisions="settledDecisions"
      @change="update"
      @close="close"
    />
    <OfferPanel
      v-else-if="hasDetailBeside && top"
      :id="top.id"
      class="col-start-2 row-start-2 min-w-0 pb-8"
    />
  </div>
</template>
