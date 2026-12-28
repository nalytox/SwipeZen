<script setup lang="ts">
import type { MatchDetail } from '@swipzen/shared/common'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type StyleValue,
} from 'vue'
import { getMatch } from '../../../api/candidate/matches'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { useMediaQuery } from '../deck/useMediaQuery'
import { isNotFound } from '../profile/profileItems'

const props = defineProps<{ id: string }>()

const root = useTemplateRef<HTMLElement>('root')
const match = shallowRef<MatchDetail | null>(null)
const notFound = ref(false)
const loadError = ref<string | null>(null)
// The sm breakpoint. There the circle goes to the right and the company to the lower half.
const isWide = useMediaQuery('(min-width: 40rem)')

let loading = new AbortController()
onBeforeUnmount(() => loading.abort())

async function load() {
  loading.abort()
  loading = new AbortController()
  const { signal } = loading
  match.value = null
  notFound.value = false
  loadError.value = null
  try {
    const found = await getMatch(props.id, signal)
    if (!signal.aborted) match.value = found
  } catch (error) {
    if (signal.aborted) return
    if (isNotFound(error)) notFound.value = true
    else loadError.value = apiErrorMessage(error)
  }
}
watch(() => props.id, load, { immediate: true })

const screen = computed(() => {
  if (match.value) return 'match'
  if (notFound.value) return 'notFound'
  return loadError.value ? 'error' : 'loading'
})

// What had the focus goes with each change, and the title takes it unless the person moved it.
function focusTitle() {
  const active = document.activeElement
  if (active && active !== document.body) return
  root.value?.querySelector('h1')?.focus({ preventScroll: true })
}
onMounted(focusTitle)
watch(screen, focusTitle, { flush: 'post' })

// For the sizes below: only as big as the longest word fits. With some room to spare, because the
// width is of the title font and the text one is a bit wider.
const wordStyle = (text: string): StyleValue => ({ '--word': 1.08 * wordWidth(text) })
</script>

<template>
  <!-- The text and the half circles share the flow, so a long text makes the screen taller instead of
       going over the circle. The title takes the focus by itself: an outline there would look like
       something to press. -->
  <main
    ref="root"
    class="relative flex min-h-dvh [&_h1]:outline-none"
    :class="
      match
        ? 'flex-col gap-1 [--radius:120px] sm:[--radius:min(220px,27.5dvh,17.2vw)]'
        : 'items-center justify-center p-4'
    "
  >
    <template v-if="match">
      <section class="flex grow basis-[0px] flex-col bg-lilac">
        <div
          class="mx-auto flex w-full max-w-7xl grow flex-col gap-6 px-[24px] sm:flex-row sm:px-[min(64px,5vw)]"
        >
          <div
            class="@container min-w-0 grow pt-[calc(44px+env(safe-area-inset-top))] sm:pt-[calc(min(60px,7.5dvh)+env(safe-area-inset-top))] sm:pb-6"
          >
            <h1
              tabindex="-1"
              class="text-[length:min(4rem,100cqw/4.7)]/[0.98] font-bold tracking-[-0.027em] whitespace-nowrap sm:text-[length:min(9.25rem,100cqw/4.64)]/none sm:tracking-[-0.038em]"
            >
              Hay Match
            </h1>
            <p
              v-if="!isWide"
              class="mt-3.5 font-display text-lg text-[length:max(0.75rem,min(var(--text-lg),100cqw/var(--word)))] font-semibold text-balance [word-spacing:0.05em]"
              :style="wordStyle(match.counterpart.name)"
            >
              con {{ match.counterpart.name }}
            </p>
          </div>
          <div
            class="h-(--radius) w-[calc(2*var(--radius))] shrink-0 self-center rounded-t-full bg-white sm:self-end"
            aria-hidden="true"
          />
        </div>
      </section>

      <section class="flex grow basis-[0px] flex-col bg-ink text-white">
        <div
          class="mx-auto flex w-full max-w-7xl grow flex-col gap-6 px-[24px] sm:flex-row-reverse sm:px-[min(64px,5vw)]"
        >
          <div
            class="h-(--radius) w-[calc(2*var(--radius))] shrink-0 self-center rounded-b-full bg-lilac sm:self-start"
            aria-hidden="true"
          />
          <div
            class="@container flex min-w-0 grow flex-col justify-end pb-[calc(34px+env(safe-area-inset-bottom))] sm:justify-between sm:pt-[min(60px,7.5dvh)] sm:pb-[calc(min(60px,7.5dvh)+env(safe-area-inset-bottom))]"
          >
            <div>
              <h2
                v-if="isWide"
                class="mb-3.5 text-[length:max(0.75rem,min(2.75rem,11dvh,100cqw/var(--word)))]/[1.05] font-bold tracking-[-0.024em]"
                :style="wordStyle(match.counterpart.name)"
              >
                {{ match.counterpart.name }}
              </h2>
              <p
                class="text-[length:max(0.75rem,min(1rem,100cqw/var(--word)))] sm:text-[length:max(0.75rem,min(1.25rem,100cqw/var(--word)))]"
                :style="wordStyle(match.jobOffer.title)"
              >
                {{ match.jobOffer.title }}
              </p>
            </div>
            <!-- The gap between rows leaves room for the finger area of each link. -->
            <div
              class="mt-7.5 flex flex-wrap justify-between gap-x-5 gap-y-7 sm:justify-start sm:gap-x-11"
            >
              <RouterLink :to="{ name: 'candidate.matches' }" class="link outline-white">
                Ver contacto
              </RouterLink>
              <RouterLink :to="{ name: 'candidate.home' }" class="link outline-white">
                Seguir explorando
              </RouterLink>
            </div>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <h1 tabindex="-1" class="sr-only">Match</h1>
      <EmptyState
        v-if="screen === 'notFound'"
        role="alert"
        class="max-w-md *:first:px-[24px]!"
        title="No encontramos este Match"
        description="Puede que el enlace esté incompleto."
      >
        <LinkButton :to="{ name: 'candidate.matches' }">Ir a Matches</LinkButton>
      </EmptyState>
      <!-- There is no menu here, so this is the way out. -->
      <div v-else-if="loadError" class="flex w-full max-w-md flex-col gap-7.5">
        <ErrorState
          class="*:first:px-[24px]!"
          title="No pudimos cargar tu Match"
          :description="loadError"
          @retry="load"
        />
        <p class="px-[24px]">
          <RouterLink :to="{ name: 'candidate.matches' }" class="link">Ir a Matches</RouterLink>
        </p>
      </div>
      <AppSpinner v-else size="lg" label="Cargando tu Match" />
    </template>
  </main>
</template>
