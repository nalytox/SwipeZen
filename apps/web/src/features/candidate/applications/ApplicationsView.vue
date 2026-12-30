<script setup lang="ts">
import type { ApplicationForCandidate, JobOfferCard } from '@swipzen/shared/common'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getApplications } from '../../../api/candidate/applications'
import { currentSession } from '../../../api/client'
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
import { offersBeingSaved, sendMatch } from '../deck/decisions'
import { fitTitle } from '../fitTitle'
import { isFocusLost } from '../isFocusLost'
import ConfirmWithdraw from './ConfirmWithdraw.vue'
import { hasChanged } from './hasChanged'
import { unknownOutcome } from './unknownOutcome'
import { useStillHere } from './useStillHere'

const toast = useToast()
const router = useRouter()
const isStillHere = useStillHere()

const root = useTemplateRef<HTMLElement>('root')
// null until the API answers.
const applications = ref<ApplicationForCandidate[] | null>(null)
const loadError = ref<string | null>(null)
const withdrawing = ref<ApplicationForCandidate | null>(null)
// The id of the application. Meanwhile no other action starts: the answer leaves this screen.
const confirming = ref<string | null>(null)

// The ones that wait for the candidate go first, as blocks.
const accepted = computed(() => applications.value?.filter(({ status }) => status === 'ACCEPTED'))
const others = computed(() => applications.value?.filter(({ status }) => status !== 'ACCEPTED'))

let loading = new AbortController()
onBeforeUnmount(() => loading.abort())

const sendingIds = computed(() => offersBeingSaved('APPLY'))
const changingIds = computed(() => offersBeingSaved('WITHDRAW', 'MATCH'))
// On their way since an earlier visit, whose screen can no longer update the list.
const changedBefore = changingIds.value
const pendingIds = computed(() => [
  ...sendingIds.value,
  ...changingIds.value.filter((id) => changedBefore.includes(id)),
])

// An answer that comes late cannot undo a withdrawal, which is final.
async function load() {
  loading.abort()
  loading = new AbortController()
  const { signal } = loading
  if (!applications.value?.length) applications.value = null
  loadError.value = null
  try {
    const answer = await getApplications(signal)
    if (signal.aborted) return
    const withdrawn = applications.value?.filter(({ status }) => status === 'WITHDRAWN')
    const focused = document.activeElement
    applications.value = answer.map((item) => withdrawn?.find(({ id }) => id === item.id) ?? item)
    void nextTick(() => {
      if (focused?.isConnected === false) root.value?.querySelector('h1')?.focus()
    })
  } catch (error) {
    if (signal.aborted) return
    const reason = apiErrorMessage(error)
    if (applications.value) toast.show(`No pudimos actualizar la lista. ${reason}`, 'error')
    else loadError.value = reason
  }
}
let latest = load()

// Also after one that failed: the API may have saved it without its answer arriving. With an error
// on screen, its own button loads the list.
watch(pendingIds, (now, before) => {
  if (!loadError.value && before.some((id) => !now.includes(id))) latest = load()
})

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void load()
}

function askToWithdraw(application: ApplicationForCandidate) {
  if (!confirming.value) withdrawing.value = application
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

async function confirm(application: ApplicationForCandidate, event: MouseEvent) {
  if (confirming.value) return
  const button = event.currentTarget as HTMLElement
  confirming.value = application.id
  const session = currentSession()
  try {
    const { id } = await sendMatch(application)
    if (await isStillHere()) await openMatch(id)
    // Also when they went somewhere else, but not to another account.
    if (router.currentRoute.value.params.id !== id && session === currentSession()) {
      showConfirmed(application)
    }
  } catch (error) {
    const isHere = await isStillHere()
    if (session !== currentSession()) return
    if (!isHere) {
      toast.show(unknownOutcome(application, 'MATCH'), 'error')
      return
    }
    if (hasChanged(error)) {
      await onChanged(application, 'MATCH')
      return
    }
    const { companyName } = application.jobOffer
    // It may have arrived without its answer.
    toast.show(
      `No sabemos si tu Match con ${companyName} quedó confirmado. Inténtalo de nuevo.`,
      'error',
    )
    const movesFocus = isFocusLost()
    confirming.value = null
    await nextTick()
    if (movesFocus) button.focus()
  } finally {
    confirming.value = null
  }
}

async function openMatch(id: string) {
  try {
    await router.push({ name: 'candidate.match', params: { id } })
  } catch {
    // Below, because a navigation that another one replaced does not reject.
  }
  // The screen could not be opened, but the Match is there.
  if (await isStillHere()) await reload()
}

// The button that was pressed goes with the list, so the focus waits in the title.
async function reload() {
  withdrawing.value = null
  applications.value = null
  latest = load()
  // The dialog keeps the focus in it. Without one, the person may have moved it.
  const movesFocus = !confirming.value || isFocusLost()
  await nextTick()
  if (movesFocus) root.value?.querySelector('h1')?.focus()
  // An application that ends meanwhile asks for the list again, and only the last one brings it.
  let awaited
  do await (awaited = latest)
  while (awaited !== latest)
}

function showConfirmed({ jobOffer }: ApplicationForCandidate) {
  toast.show(
    `Tu Match con ${jobOffer.companyName} por «${jobOffer.title}» ya está confirmado.`,
    'success',
  )
}

async function onChanged(application: ApplicationForCandidate, wanted: 'WITHDRAWN' | 'MATCH') {
  const session = currentSession()
  await reload()
  const isHere = await isStillHere()
  if (session !== currentSession()) return
  if (!isHere) {
    toast.show(unknownOutcome(application, wanted), 'error')
    return
  }
  // Without the list nobody knows how it is now, and the screen already says that it failed.
  if (!applications.value) return
  const name = `Tu postulación a «${application.jobOffer.title}»`
  const status = applications.value.find(({ id }) => id === application.id)?.status
  // An earlier try may have arrived without its answer.
  if (status !== wanted) toast.show(`${name} ya había cambiado.`, 'error')
  else if (wanted === 'MATCH') showConfirmed(application)
  else toast.show(`${name} ya está retirada.`, 'success')
}

function onClose(isUncertain: boolean) {
  if (isUncertain) void reload()
  else withdrawing.value = null
}

const isBusy = ({ jobOffer }: ApplicationForCandidate) =>
  confirming.value !== null || changingIds.value.includes(jobOffer.id)

// The same title may be in two companies.
const nameOf = ({ title, companyName }: JobOfferCard) => `${title} de ${companyName}`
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
      v-else-if="!applications || (applications.length === 0 && sendingIds.length > 0)"
      size="lg"
      :label="sendingIds.length > 0 ? 'Enviando tu postulación' : 'Buscando tus postulaciones'"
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
                fitTitle(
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
                :disabled="isBusy(application)"
                :aria-label="`Declinar ${nameOf(application.jobOffer)}`"
                @click="askToWithdraw(application)"
              >
                Declinar
              </AppButton>
              <AppButton
                :aria-label="`Confirmar Match con ${application.jobOffer.companyName} por ${application.jobOffer.title}`"
                :loading="confirming === application.id"
                :disabled="isBusy(application)"
                @click="confirm(application, $event)"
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
              :style="fitTitle(application.jobOffer.title, '1.0625rem', '54px')"
            >
              {{ application.jobOffer.title }}
            </h2>
          </StatusLine>
          <!-- In line with the text, or from the edge where a very large one needs all the width. -->
          <div v-if="application.status === 'PENDING'" class="mt-2 pl-[54px] @max-[8rem]:pl-0">
            <button
              type="button"
              class="link-quiet text-left disabled:pointer-events-none"
              :disabled="isBusy(application)"
              :aria-label="`Retirar postulación a ${nameOf(application.jobOffer)}`"
              @click="askToWithdraw(application)"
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
      @changed="onChanged(withdrawing, 'WITHDRAWN')"
      @close="onClose"
    />
  </div>
</template>
