<script setup lang="ts">
import type { ApplicationForCandidate, JobOfferCard } from '@swipzen/shared/common'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { getApplications } from '../../../api/candidate/applications'
import { wordWidth } from '../../../components/swipe/titleSize'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import HalvesFigure from '../../../components/ui/HalvesFigure.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import StatusLine from '../../../components/ui/StatusLine.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import { useComingSoon } from '../useComingSoon'
import ConfirmWithdraw from './ConfirmWithdraw.vue'

const toast = useToast()
const comingSoon = useComingSoon()

const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const applications = ref<ApplicationForCandidate[] | null>(null)
const loadError = ref<string | null>(null)
const withdrawing = ref<ApplicationForCandidate | null>(null)

// The ones that wait for the candidate go first, as blocks.
const accepted = computed(() => applications.value?.filter(({ status }) => status === 'ACCEPTED'))
const others = computed(() => applications.value?.filter(({ status }) => status !== 'ACCEPTED'))

const loading = new AbortController()
onBeforeUnmount(() => loading.abort())

// The list goes away while it loads: with nothing to withdraw meanwhile, an answer that comes late
// cannot undo a withdrawal.
async function load() {
  applications.value = null
  loadError.value = null
  try {
    applications.value = await getApplications(loading.signal)
  } catch (error) {
    if (!loading.signal.aborted) loadError.value = apiErrorMessage(error)
  }
}

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void load()
}

async function onWithdrawn(withdrawn: ApplicationForCandidate) {
  applications.value =
    applications.value?.map((item) => (item.id === withdrawn.id ? withdrawn : item)) ?? null
  withdrawing.value = null
  toast.show('Retiramos tu postulación.', 'success')
  // Only after the dialog closes, because it gives the focus back to a button that is gone.
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-application="${withdrawn.id}"] h2`)?.focus()
}

// The button that opened the dialog goes with the list, so the focus waits in the title.
async function reload() {
  withdrawing.value = null
  const loaded = load()
  await nextTick()
  root.value?.querySelector('h1')?.focus()
  await loaded
}

async function onChanged({ id, jobOffer }: ApplicationForCandidate) {
  await reload()
  if (loading.signal.aborted) return
  const name = `Tu postulación a «${jobOffer.title}»`
  // An earlier try may have arrived without its answer.
  if (applications.value?.find((item) => item.id === id)?.status === 'WITHDRAWN') {
    toast.show(`${name} ya está retirada.`, 'success')
  } else {
    toast.show(`${name} ya había cambiado.`, 'error')
  }
}

function onClose(isUncertain: boolean) {
  if (isUncertain) void reload()
  else withdrawing.value = null
}

// The same title may be in two companies.
const nameOf = ({ title, companyName }: JobOfferCard) => `${title} de ${companyName}`

// On a narrow screen or with a large text, only as big as its longest word fits. A word too long even
// for that breaks before it gets too small to read.
function titleStyle(title: string, size: string, sides: string) {
  return { fontSize: `max(0.75rem, min(${size}, (100cqw - ${sides}) / ${wordWidth(title)}))` }
}

void load()
</script>

<template>
  <!-- The sides are in px: in rem, a very large text would leave no room for a word. -->
  <div ref="root" class="w-full max-w-3xl pb-8">
    <PageHeader title="Postulaciones" />

    <ErrorState
      v-if="loadError"
      class="*:first:px-[24px]!"
      title="No pudimos cargar la lista"
      :description="loadError"
      @retry="retry"
    />
    <AppSpinner
      v-else-if="!applications"
      size="lg"
      label="Buscando tus postulaciones"
      class="w-full justify-center py-12"
    />
    <EmptyState
      v-else-if="applications.length === 0"
      class="*:first:px-[24px]!"
      title="Aún no postulas"
      description="Cuando postules, verás aquí en qué va."
    >
      <LinkButton :to="{ name: 'candidate.home' }">Ir a Explorar</LinkButton>
    </EmptyState>
    <template v-else>
      <ul v-if="accepted?.length" class="mb-7.5 flex flex-col gap-3.5">
        <li v-for="application in accepted" :key="application.id">
          <SplitCard as="article" class="*:first:px-[24px]!">
            <div class="flex items-start justify-between gap-4">
              <p class="font-semibold">Te toca a ti</p>
              <HalvesFigure them="full" you="full" tone="on-lilac" class="h-auto w-[48px]" />
            </div>
            <h2
              class="mt-5 mb-2 text-xl font-bold"
              :style="
                titleStyle(
                  `Le interesas a ${application.jobOffer.companyName}`,
                  'var(--text-xl)',
                  '48px',
                )
              "
            >
              Le interesas a {{ application.jobOffer.companyName }}
            </h2>
            <p>{{ application.jobOffer.title }}</p>
            <template #actions>
              <AppButton
                variant="secondary"
                :aria-label="`Declinar ${nameOf(application.jobOffer)}`"
                @click="withdrawing = application"
              >
                Declinar
              </AppButton>
              <AppButton
                :aria-label="`Confirmar Match con ${application.jobOffer.companyName} por ${application.jobOffer.title}`"
                @click="comingSoon"
              >
                Confirmar Match
              </AppButton>
            </template>
          </SplitCard>
        </li>
      </ul>

      <ul v-if="others?.length" class="flex flex-col gap-7.5 px-[8px] lg:px-0">
        <li
          v-for="application in others"
          :key="application.id"
          :data-application="application.id"
          class="@container"
        >
          <StatusLine
            class="gap-[18px]!"
            :status="application.status"
            :name="application.jobOffer.companyName"
          >
            <h2
              tabindex="-1"
              class="text-[1.0625rem]/[1.2] font-semibold tracking-[-0.01em]"
              :style="titleStyle(application.jobOffer.title, '1.0625rem', '54px')"
            >
              {{ application.jobOffer.title }}
            </h2>
          </StatusLine>
          <!-- In line with the text, or from the edge where a very large one needs all the width. -->
          <div v-if="application.status === 'PENDING'" class="mt-2 pl-[54px] @max-[8rem]:pl-0">
            <button
              type="button"
              class="link-quiet text-left"
              :aria-label="`Retirar postulación a ${nameOf(application.jobOffer)}`"
              @click="withdrawing = application"
            >
              Retirar postulación
            </button>
          </div>
        </li>
      </ul>
    </template>

    <ConfirmWithdraw
      v-if="withdrawing"
      :application="withdrawing"
      @withdrawn="onWithdrawn"
      @changed="onChanged(withdrawing)"
      @close="onClose"
    />
  </div>
</template>
