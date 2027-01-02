<script setup lang="ts">
import type { JobStatus } from '@swipzen/shared/common'
import type { JobOfferSummary } from '@swipzen/shared/employer'
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getJobs } from '../../../api/employer/jobs'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppCard from '../../../components/ui/AppCard.vue'
import AppSelect from '../../../components/ui/AppSelect.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { describeJob } from '../format'
import JobToReview from './JobToReview.vue'

// `slug` is how it is written in the address.
const FILTERS: { value: JobStatus; label: string; slug: string }[] = [
  { value: 'ACTIVE', label: 'Activas', slug: 'activas' },
  { value: 'PAUSED', label: 'Pausadas', slug: 'pausadas' },
  { value: 'DRAFT', label: 'Borradores', slug: 'borradores' },
  { value: 'CLOSED', label: 'Cerradas', slug: 'cerradas' },
]
// Up to this many, all of them are found at a glance.
const MAX_UNFILTERED = 6

const route = useRoute()
const router = useRouter()
const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const jobs = ref<JobOfferSummary[] | null>(null)
const loadError = ref<string | null>(null)
const presentFilters = computed(() =>
  FILTERS.filter(({ value }) => jobs.value?.some(({ status }) => status === value)),
)
const canFilter = computed(
  () => (jobs.value?.length ?? 0) > MAX_UNFILTERED && presentFilters.value.length > 1,
)
// It lives in the address, to still be there after going back or reloading. Without a selector on
// the screen there would be no way to remove it. Not '', which AppSelect keeps for its placeholder.
const filter = computed(() => {
  const asked = presentFilters.value.find(({ slug }) => slug === route.query.estado)
  return canFilter.value && asked ? asked.value : 'ALL'
})

function changeFilter(value: string) {
  const slug = FILTERS.find((option) => option.value === value)?.slug
  void router.replace({ query: slug ? { estado: slug } : {} })
}
const shown = computed(
  () => jobs.value?.filter(({ status }) => filter.value === 'ALL' || filter.value === status) ?? [],
)
const toReview = computed(() => shown.value.filter(({ counts }) => counts.PENDING > 0))
const others = computed(() => shown.value.filter(({ counts }) => counts.PENDING === 0))

const loading = new AbortController()
onBeforeUnmount(() => loading.abort())

async function load() {
  loadError.value = null
  try {
    jobs.value = await getJobs(loading.signal)
  } catch (error) {
    if (!loading.signal.aborted) loadError.value = apiErrorMessage(error)
  }
}

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void load()
}

void load()
</script>

<template>
  <div ref="root" class="pb-8">
    <PageHeader title="Ofertas">
      <RouterLink :to="{ name: 'employer.job.new' }" class="link">Nueva oferta</RouterLink>
    </PageHeader>

    <ErrorState
      v-if="loadError"
      title="No pudimos cargar tus ofertas"
      :description="loadError"
      @retry="retry"
    />
    <AppSpinner
      v-else-if="!jobs"
      size="lg"
      label="Buscando tus ofertas"
      class="w-full justify-center py-12"
    />
    <EmptyState
      v-else-if="jobs.length === 0"
      title="Aún no tienes ofertas"
      description="Cuando publiques una, verás aquí quién postula."
    >
      <LinkButton :to="{ name: 'employer.job.new' }">Crear la primera</LinkButton>
    </EmptyState>
    <template v-else>
      <SplitCard v-if="canFilter" tone="fields" class="mb-3.5 lg:mb-5 lg:max-w-80">
        <AppSelect
          :model-value="filter"
          label="Mostrar"
          :options="[{ value: 'ALL', label: 'Todas' }, ...presentFilters]"
          @update:model-value="changeFilter"
        />
      </SplitCard>

      <div
        class="flex flex-col gap-3.5 lg:flex-row lg:items-start lg:gap-5 *:flex *:min-w-0 *:flex-col *:gap-3.5 lg:*:gap-5"
      >
        <ul v-if="toReview.length > 0" class="lg:flex-[1.72]">
          <li v-for="job in toReview" :key="job.id">
            <JobToReview :job="job" />
          </li>
        </ul>
        <ul v-if="others.length > 0" class="lg:flex-1">
          <AppCard
            v-for="job in others"
            :key="job.id"
            as="li"
            class="@container relative transition-[background-color] hover:bg-lilac-100 lg:flex lg:flex-col lg:justify-between lg:gap-4 lg:px-8 lg:py-7.5"
            :class="{ 'lg:min-h-57': toReview.length > 0 }"
          >
            <h2
              class="text-lg text-[length:max(16px,min(var(--text-lg),100cqw/var(--word)))] font-semibold lg:text-[length:max(16px,min(1.625rem,100cqw/var(--word)))] lg:leading-[1.06] lg:font-bold lg:tracking-[-0.02em]"
              :style="{ '--word': wordWidth(job.title) }"
            >
              <!-- The whole block opens the offer, so a finger does not have to aim at the title. -->
              <RouterLink
                :to="{ name: 'employer.job.edit', params: { id: job.id } }"
                class="after:absolute after:inset-0"
                >{{ job.title }}</RouterLink
              >
            </h2>
            <p class="mt-1 text-sm text-ink-muted lg:mt-0 lg:text-base">{{ describeJob(job) }}</p>
          </AppCard>
        </ul>
      </div>
    </template>
  </div>
</template>
