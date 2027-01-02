<script setup lang="ts">
import type { MatchDetail } from '@swipzen/shared/common'
import type { JobOfferSummary } from '@swipzen/shared/employer'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getJobs } from '../../../api/employer/jobs'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSelect from '../../../components/ui/AppSelect.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { telHref } from '../format'
import { useMatches } from './useMatches'

// Up to this many, all of them are found at a glance.
const MAX_UNFILTERED = 6

const toast = useToast()
const route = useRoute()
const router = useRouter()
const root = useTemplateRef<HTMLElement>('root')

// Only for the filter: without them the list is shown the same.
const jobs = shallowRef<JobOfferSummary[]>([])
const jobsSettled = ref(false)
const offers = computed(() => jobs.value.filter(({ counts }) => counts.MATCH > 0))
const canFilter = computed(
  () =>
    offers.value.length > 1 &&
    offers.value.reduce((total, { counts }) => total + counts.MATCH, 0) > MAX_UNFILTERED,
)
const options = computed(() => [
  { value: 'ALL', label: 'Todas' },
  ...offers.value.map(({ id, title }) => ({ value: id, label: title })),
])

// The chosen offer lives in the address, to still be there after going back or reloading. Only one
// of the selector counts. Not '', which AppSelect keeps for its disabled placeholder.
const filter = computed(() => {
  const asked = offers.value.find(({ id }) => id === route.query.oferta)
  return canFilter.value && asked ? asked.id : 'ALL'
})
const { matches, error, hasMore, reload, loadMore } = useMatches(() => {
  // Until the offers arrive, there is no telling whether the one in the address is theirs.
  if (route.query.oferta !== undefined && !jobsSettled.value) return null
  return filter.value === 'ALL' ? undefined : filter.value
})

const leaving = new AbortController()
onBeforeUnmount(() => leaving.abort())

async function loadJobs() {
  jobsSettled.value = false
  try {
    jobs.value = await getJobs(leaving.signal)
  } catch {
    // No filter then.
  }
  jobsSettled.value = true
}

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  if (jobs.value.length === 0) void loadJobs()
  void reload()
}

const loadingMore = ref(false)

function changeFilter(value: string) {
  void router.replace({ query: value === 'ALL' ? {} : { oferta: value } })
}

// What was on its way belongs to the previous list.
watch(filter, () => (loadingMore.value = false))

// A button loses the focus when it is disabled. If the person moved it meanwhile, it stays there.
function isFocusLost() {
  const active = document.activeElement
  return !active || active === document.body || active.matches(':disabled')
}

async function showMore(event: MouseEvent) {
  if (loadingMore.value) return
  const button = event.currentTarget as HTMLElement
  const shownCount = matches.value?.length ?? 0
  loadingMore.value = true
  try {
    await loadMore()
  } catch {
    toast.show('No pudimos cargar más Matches. Inténtalo de nuevo.', 'error')
  }
  const movesFocus = isFocusLost()
  loadingMore.value = false
  await nextTick()
  if (!movesFocus) return
  const names = root.value?.querySelectorAll<HTMLElement>('article h2 a')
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
  if (phone) links.push({ label: 'Teléfono', text: phone, href: telHref(phone) })
  return links
}

// On a narrow screen or with a large text, only as big as its longest word fits. A word too long even
// for that breaks before it gets too small to read. With some room to spare, because the width is of
// the title font and the text one is a bit wider.
function fitWord(text: string, size: string) {
  return { fontSize: `max(0.75rem, min(${size}, 100cqw / ${1.08 * wordWidth(text)}))` }
}

void loadJobs()
</script>

<template>
  <div ref="root" class="w-full max-w-3xl pb-8">
    <PageHeader title="Matches" />

    <SplitCard v-if="canFilter" tone="fields" class="mb-3.5 lg:mb-5 lg:max-w-80">
      <AppSelect
        :model-value="filter"
        label="Oferta"
        :options="options"
        @update:model-value="changeFilter"
      />
    </SplitCard>

    <!-- It waits for both answers, so the filter does not push the list down later. -->
    <AppSpinner
      v-if="!jobsSettled || !(matches || error)"
      size="lg"
      label="Buscando tus Matches"
      class="w-full justify-center py-12"
    />
    <ErrorState
      v-else-if="error"
      class="*:first:px-[24px]!"
      title="No pudimos cargar tus Matches"
      :description="error"
      @retry="retry"
    />
    <EmptyState
      v-else-if="!matches?.length"
      class="*:first:px-[24px]!"
      title="Aún no tienes Matches"
      description="Cuando una persona que aceptaste confirme, verás aquí su contacto."
    >
      <LinkButton :to="{ name: 'employer.home' }">Ir a Ofertas</LinkButton>
    </EmptyState>
    <template v-else>
      <!-- No padding on the right: on a 375 px phone it would break a common address in two lines. -->
      <ul class="grid grid-cols-1 gap-10 pt-3 pl-[8px] lg:grid-cols-2 lg:pl-0">
        <li v-for="match in matches" :key="match.id">
          <!-- With a large text, the halves go above to leave it all the width. -->
          <article class="flex flex-wrap items-start gap-x-[20px] gap-y-4">
            <!-- The two halves, aligned: it is the drawing of a Match. -->
            <div class="flex flex-col gap-1 pt-0.5" aria-hidden="true">
              <span class="h-[32px] w-[64px] rounded-t-full bg-lilac" />
              <span class="h-[32px] w-[64px] rounded-b-full bg-ink" />
            </div>
            <div class="@container min-w-0 flex-1 basis-44">
              <!-- Room between two lines for the underline. The margin takes it back from the ends, so
                   a name of one line stays where the design has it. The title draws the focus: around
                   the finger area of the link, it would cross out the text below. -->
              <h2
                class="-my-[0.095em] w-fit max-w-full leading-[1.25] font-bold tracking-[-0.02em] has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
                :style="fitWord(match.counterpart.name, '1.5625rem')"
              >
                <RouterLink
                  :to="{
                    name: 'employer.application',
                    params: { id: match.applicationId },
                    query: filter === 'ALL' ? {} : { oferta: filter },
                  }"
                  class="link max-w-full font-bold underline-offset-[0.2em] outline-none"
                  >{{ match.counterpart.name }}</RouterLink
                >
              </h2>
              <p
                class="mt-1.25 text-pretty text-ink-muted"
                :style="fitWord(match.jobOffer.title, '1rem')"
              >
                {{ match.jobOffer.title }}
              </p>

              <!-- The gap leaves room for the finger area of each link. -->
              <dl class="mt-4 flex flex-col gap-5.5">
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
            </div>
          </article>
        </li>
      </ul>

      <AppButton
        v-if="hasMore"
        variant="secondary"
        class="mt-10 w-full"
        :loading="loadingMore"
        @click="showMore"
      >
        Ver más
      </AppButton>
    </template>
  </div>
</template>
