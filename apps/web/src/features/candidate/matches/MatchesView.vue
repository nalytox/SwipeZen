<script setup lang="ts">
import type { MatchDetail } from '@swipzen/shared/common'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { getMatches } from '../../../api/candidate/matches'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import { offersBeingSaved } from '../deck/decisions'
import { isFocusLost } from '../isFocusLost'

const toast = useToast()

const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const matches = shallowRef<MatchDetail[] | null>(null)
const nextCursor = ref<string | null>(null)
const loadError = ref<string | null>(null)
const loadingMore = ref(false)
// How many: two can be confirmed almost at once.
const refreshing = ref(0)

const loading = new AbortController()
const { signal } = loading
onBeforeUnmount(() => loading.abort())

async function loadPage() {
  const cursor = nextCursor.value
  const page = await getMatches(cursor ?? undefined, signal)
  if (signal.aborted) return
  // A refresh brought the list first, and it is newer.
  if (!cursor && matches.value?.length) return
  const shown = matches.value ?? []
  const ids = new Set(shown.map(({ id }) => id))
  matches.value = [...shown, ...page.items.filter(({ id }) => !ids.has(id))]
  nextCursor.value = page.nextCursor
  if (matches.value.length > 0) loadError.value = null
}

async function load() {
  loadError.value = null
  try {
    await loadPage()
  } catch (error) {
    // A refresh may have brought the list meanwhile.
    if (!signal.aborted && !matches.value?.length) loadError.value = apiErrorMessage(error)
  }
}

// The newest ones go first, and the pages already on screen stay as they are.
async function refresh() {
  refreshing.value++
  try {
    const page = await getMatches(undefined, signal)
    if (signal.aborted) return
    const shown = matches.value ?? []
    const ids = new Set(shown.map(({ id }) => id))
    const focused = document.activeElement
    matches.value = [...page.items.filter(({ id }) => !ids.has(id)), ...shown]
    if (shown.length === 0) nextCursor.value = page.nextCursor
    // The first load may have failed while this one was on its way.
    loadError.value = null
    await nextTick()
    if (focused?.isConnected === false) root.value?.querySelector('h1')?.focus()
  } catch (error) {
    if (!signal.aborted) {
      const reason = apiErrorMessage(error)
      // An empty list would say that there are none, and there may be one.
      if (matches.value?.length) toast.show(`No pudimos actualizar la lista. ${reason}`, 'error')
      else loadError.value = reason
    }
  }
  refreshing.value--
}

// One confirmed in Postulaciones just before coming here. Also after one that failed: the API may
// have saved it without its answer arriving. With an error on screen, its own button loads the list.
const confirming = computed(() => offersBeingSaved('MATCH'))
const isFirstOnItsWay = computed(() => confirming.value.length > 0 || refreshing.value > 0)
watch(confirming, (now, before) => {
  if (!loadError.value && before.some((id) => !now.includes(id))) void refresh()
})

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  matches.value = null
  void load()
}

async function loadMore(event: MouseEvent) {
  if (loadingMore.value) return
  const button = event.currentTarget as HTMLElement
  const lastShown = matches.value?.at(-1)?.id
  loadingMore.value = true
  try {
    await loadPage()
  } catch {
    if (!signal.aborted) {
      toast.show('No pudimos cargar más Matches. Inténtalo de nuevo.', 'error')
    }
  }
  if (signal.aborted) return
  const movesFocus = isFocusLost()
  loadingMore.value = false
  await nextTick()
  if (!movesFocus) return
  const names = root.value?.querySelectorAll<HTMLElement>('article h2')
  // Counted now: a refresh may have added some on top.
  const shownCount = (matches.value?.findIndex(({ id }) => id === lastShown) ?? -1) + 1
  const firstNew = names?.[shownCount]
  if (firstNew) firstNew.focus()
  else if (button.isConnected) button.focus()
  else names?.[shownCount - 1]?.focus()
}

function contactLinks({ email, phone }: MatchDetail['counterpartContact']) {
  const links: { label: string; text: string; href: string }[] = []
  if (email) {
    const address = encodeURIComponent(email).replace('%40', '@')
    links.push({ label: 'Correo', text: email, href: `mailto:${address}` })
  }
  if (phone) {
    // The "(0)" of an international number is only dialed inside its country.
    const number = phone
      .trim()
      .replace(/^(\+.*?)\(0\)/, '$1')
      .replace(/(?!^\+)\D/g, '')
    links.push({ label: 'Teléfono', text: phone, href: `tel:${number}` })
  }
  return links
}

// On a narrow screen or with a large text, only as big as its longest word fits. A word too long even
// for that breaks before it gets too small to read. With some room to spare, because the width is of
// the title font and the text one is a bit wider.
function fitWord(text: string, size: string) {
  return { fontSize: `max(0.75rem, min(${size}, 100cqw / ${1.08 * wordWidth(text)}))` }
}

void load()
</script>

<template>
  <div ref="root" class="w-full max-w-3xl pb-8">
    <PageHeader title="Matches" />

    <ErrorState
      v-if="loadError"
      class="*:first:px-[24px]!"
      title="No pudimos cargar tus Matches"
      :description="loadError"
      @retry="retry"
    />
    <AppSpinner
      v-else-if="!matches || (matches.length === 0 && isFirstOnItsWay)"
      size="lg"
      :label="matches ? 'Confirmando tu Match' : 'Buscando tus Matches'"
      class="w-full justify-center py-12"
    />
    <EmptyState
      v-else-if="matches.length === 0"
      class="*:first:px-[24px]!"
      title="Aún no tienes Matches"
      description="Cuando confirmes uno, verás aquí cómo contactar a la empresa."
    >
      <LinkButton :to="{ name: 'candidate.applications' }">Ir a Postulaciones</LinkButton>
    </EmptyState>
    <template v-else>
      <ul class="grid grid-cols-1 gap-10 px-[8px] pt-3 lg:grid-cols-2 lg:px-0">
        <li v-for="match in matches" :key="match.id">
          <!-- With a large text, the halves go above to leave it all the width. -->
          <article class="flex flex-wrap items-start gap-x-[20px] gap-y-4">
            <!-- The two halves, aligned: it is the drawing of a Match. -->
            <div class="flex flex-col gap-1 pt-0.5" aria-hidden="true">
              <span class="h-[32px] w-[64px] rounded-t-full bg-lilac" />
              <span class="h-[32px] w-[64px] rounded-b-full bg-ink" />
            </div>
            <div class="@container min-w-0 flex-1 basis-44">
              <h2
                tabindex="-1"
                class="leading-[1.06] font-bold tracking-[-0.02em]"
                :style="fitWord(match.counterpart.name, '1.5625rem')"
              >
                {{ match.counterpart.name }}
              </h2>
              <p
                class="mt-1.25 text-pretty text-ink-muted"
                :style="fitWord(match.jobOffer.title, '1rem')"
              >
                {{ match.jobOffer.title }}
              </p>

              <!-- The gap leaves room for the finger area of each link. -->
              <dl
                v-if="match.counterpartContact.email || match.counterpartContact.phone"
                class="mt-4 flex flex-col gap-5.5"
              >
                <div v-for="link in contactLinks(match.counterpartContact)" :key="link.label">
                  <dt class="sr-only">{{ link.label }}</dt>
                  <dd>
                    <!-- A long address breaks before its @ and not at any letter. -->
                    <a :href="link.href" class="link max-w-full"
                      ><template v-for="(part, index) in link.text.split(/(?=@)/)" :key="index"
                        ><wbr v-if="index > 0" />{{ part }}</template
                      ></a
                    >
                  </dd>
                </div>
              </dl>
              <p v-else class="mt-3.5 text-sm text-ink-muted">
                Todavía no publica sus datos de contacto.
              </p>
            </div>
          </article>
        </li>
      </ul>

      <AppButton
        v-if="nextCursor"
        variant="secondary"
        class="mt-10 w-full"
        :loading="loadingMore"
        @click="loadMore"
      >
        Ver más
      </AppButton>
    </template>
  </div>
</template>
