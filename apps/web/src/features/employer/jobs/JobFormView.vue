<script setup lang="ts">
import type { JobStatus } from '@swipzen/shared/common'
import type { JobOfferForEmployer, JobOfferInput } from '@swipzen/shared/employer'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  reactive,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { useRouter } from 'vue-router'
import { changeJobStatus, createJob, getJob, updateJob } from '../../../api/employer/jobs'
import { getOwnProfile } from '../../../api/employer/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage, type FieldErrors } from '../../auth/formErrors'
import { describeStatus } from '../format'
import JobActions from './JobActions.vue'
import { apiFieldErrors, isNotFound, isOutdated } from './jobErrors'
import JobFields from './JobFields.vue'
import { checkJobForm, emptyJobForm, toJobForm, type JobForm } from './jobForm'

type Action = 'save' | 'publish' | 'pause'

// The secondary one goes first.
const ACTIONS: Record<JobStatus | 'NEW', { action: Action; label: string }[]> = {
  NEW: [
    { action: 'save', label: 'Borrador' },
    { action: 'publish', label: 'Publicar' },
  ],
  DRAFT: [
    { action: 'save', label: 'Guardar borrador' },
    { action: 'publish', label: 'Publicar' },
  ],
  ACTIVE: [
    { action: 'pause', label: 'Pausar' },
    { action: 'save', label: 'Guardar cambios' },
  ],
  PAUSED: [
    { action: 'save', label: 'Guardar cambios' },
    { action: 'publish', label: 'Volver a publicar' },
  ],
  CLOSED: [],
}

type Page = {
  // Null until the first save.
  job: JobOfferForEmployer | null
  form: JobForm | null
  missing: 'job' | 'profile' | null
  loadError: string | null
  errors: FieldErrors
  apiError: string | null
  running: Action | null
}

function emptyPage(): Page {
  return reactive<Page>({
    job: null,
    form: null,
    missing: null,
    loadError: null,
    errors: {},
    apiError: null,
    running: null,
  })
}

const props = defineProps<{ id?: string }>()

const router = useRouter()
const toast = useToast()

// Each offer that is opened gets a new one, so a late answer about another does not end up in it.
const page = shallowRef(emptyPage())
const root = useTemplateRef<HTMLElement>('root')

const jobStatus = computed(() => page.value.job?.status)
const actions = computed(() => ACTIONS[jobStatus.value ?? 'NEW'])
const heading = computed(() => {
  if (jobStatus.value === 'CLOSED') return { title: 'Oferta cerrada' }
  return {
    title: props.id ? 'Editar oferta' : 'Nueva oferta',
    description: jobStatus.value && describeStatus(jobStatus.value),
  }
})

async function load() {
  const { id } = props
  const current = (page.value = emptyPage())
  try {
    const job = id ? await getJob(id) : null
    current.form = job ? toJobForm(job) : emptyJobForm((await getOwnProfile()).companyName)
    current.job = job
  } catch (error) {
    if (isNotFound(error)) current.missing = id ? 'job' : 'profile'
    else current.loadError = apiErrorMessage(error)
  }
}

async function run(action: Action) {
  const current = page.value
  if (current.running || !current.form) return
  const { input, errors } = checkJobForm(current.form)
  const isPause = action === 'pause'
  const statusBefore = current.job?.status
  current.apiError = null
  current.errors = isPause ? {} : errors

  if (isPause || input) {
    current.running = action
    await send(current, action, isPause ? undefined : input)
    current.running = null
  }
  if (current !== page.value) return

  await nextTick()
  if (focus('[aria-invalid="true"]')) return
  // The button lost the focus while it was disabled. If there is a new status, it is under the title.
  const isNews = !current.apiError && current.job?.status !== statusBefore
  if (isNews || !focus(`[data-action="${action}"]`)) focus('h1')
}

async function send(current: Page, action: Action, input?: JobOfferInput) {
  let saved = current.job
  let context = ''
  try {
    if (input) {
      saved = await (saved ? updateJob(saved.id, input) : createJob(input))
      await show(current, saved)
      context = 'Tu oferta quedó guardada, pero sin publicar. '
    }
    if (saved && action !== 'save') {
      const status = action === 'publish' ? 'ACTIVE' : 'PAUSED'
      await show(current, await changeJobStatus(saved.id, status))
    }
    toast.show(doneNotice(action, saved?.status), 'success')
  } catch (error) {
    if (current === page.value) await explain(current, error, context)
    else toast.show(context + apiErrorMessage(error), 'error')
  }
}

function doneNotice(action: Action, status?: JobStatus): string {
  if (action === 'publish') return 'Publicamos tu oferta.'
  if (action === 'pause') return 'Pausamos la oferta.'
  return status === 'DRAFT' ? 'Guardamos el borrador.' : 'Guardamos los cambios.'
}

async function show(current: Page, job: JobOfferForEmployer) {
  current.job = job
  if (current !== page.value || props.id === job.id) return
  // Replaced, so that going back does not open the empty form again.
  await router.replace({ name: 'employer.job.edit', params: { id: job.id } })
}

async function explain(current: Page, error: unknown, context: string) {
  if (current.job && isOutdated(error)) return reload(current, current.job.id)
  current.errors = apiFieldErrors(error)
  await nextTick()
  if (!root.value?.querySelector('[aria-invalid="true"]')) {
    current.apiError = context + apiErrorMessage(error)
  }
}

// Another tab changed the offer or deleted it. What is written stays.
async function reload(current: Page, id: string) {
  try {
    current.job = await getJob(id)
    const status = describeStatus(current.job.status).toLowerCase()
    toast.show(`Esta oferta ya había cambiado. Ahora está ${status}`)
  } catch (error) {
    if (isNotFound(error)) {
      current.job = null
      current.missing = 'job'
    } else {
      toast.show(apiErrorMessage(error), 'error')
    }
  }
}

function focus(selector: string): boolean {
  const element = root.value?.querySelector<HTMLElement>(selector)
  element?.focus()
  return Boolean(element)
}

async function focusTitle() {
  await nextTick()
  focus('h1')
}

async function onClosed(job: JobOfferForEmployer) {
  page.value.job = job
  await focusTitle()
}

async function onOutdated({ id }: JobOfferForEmployer) {
  await reload(page.value, id)
  await focusTitle()
}

watch(
  () => props.id,
  (id) => {
    // After the first save, the offer of the new address is already here.
    if (!id || id !== page.value.job?.id) void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  page.value = emptyPage()
})
</script>

<template>
  <div ref="root" class="max-w-3xl pb-8">
    <PageHeader v-bind="heading" />

    <EmptyState
      v-if="page.missing === 'job'"
      title="No encontramos esa oferta"
      description="Puede que ya no exista o que el enlace esté mal."
    >
      <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
    </EmptyState>
    <EmptyState
      v-else-if="page.missing === 'profile'"
      title="Completa el perfil de tu empresa"
      description="Lo necesitas para publicar ofertas."
    >
      <LinkButton :to="{ name: 'employer.profile' }">Completar perfil</LinkButton>
    </EmptyState>
    <ErrorState
      v-else-if="page.loadError"
      :title="id ? 'No pudimos cargar la oferta' : 'No pudimos abrir el formulario'"
      :description="page.loadError"
      @retry="load"
    />
    <AppSpinner v-else-if="!page.form" size="lg" class="w-full justify-center py-16" />

    <template v-else-if="page.job?.status === 'CLOSED'">
      <SplitCard tone="soft">
        <h2 class="text-xl text-[length:min(var(--text-xl),(100cqw-3rem)/7)] font-bold">
          {{ page.job.title }}
        </h2>
        <p class="mt-3 whitespace-pre-line">{{ page.job.summary }}</p>
      </SplitCard>
      <p class="px-6 pt-4.5 lg:px-0">
        Esta oferta ya no recibe postulaciones ni se puede volver a publicar.
      </p>
    </template>
    <form v-else class="flex flex-col gap-3.5" novalidate @submit.prevent="run('save')">
      <p class="px-2 text-sm text-ink-muted lg:px-0">Los campos con * son obligatorios.</p>
      <JobFields v-model="page.form" :errors="page.errors">
        <!-- Next to the buttons and not on top, which on a phone is off screen when saving. -->
        <FormAlert v-if="page.apiError" :message="page.apiError" class="mt-1" />
        <template #actions>
          <!-- Enter sends the form, and that has to save it and never publish or pause it. -->
          <AppButton
            v-for="({ action, label }, index) in actions"
            :key="action"
            :type="action === 'save' ? 'submit' : 'button'"
            :variant="index === 0 ? 'secondary' : 'primary'"
            :data-action="action"
            :loading="page.running === action"
            :disabled="page.running !== null"
            @click="action !== 'save' && run(action)"
          >
            {{ label }}
          </AppButton>
        </template>
      </JobFields>
    </form>

    <JobActions
      v-if="page.job"
      class="px-6 pt-6 lg:px-0"
      :job="page.job"
      :disabled="page.running !== null"
      @closed="onClosed"
      @outdated="onOutdated(page.job)"
      @deleted="router.replace({ name: 'employer.home' })"
    />
  </div>
</template>
