<script setup lang="ts">
import type { JobStatus } from '@swipzen/shared/common'
import type {
  JobOfferForEmployer,
  JobOfferInput,
  JobQuestionsInput,
} from '@swipzen/shared/employer'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  reactive,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { currentSession } from '../../../api/client'
import {
  changeJobStatus,
  createJob,
  getJob,
  replaceQuestions,
  updateJob,
} from '../../../api/employer/jobs'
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
import { showSaveError } from '../../candidate/profile/showSaveError'
import { useUnsavedChanges } from '../../candidate/profile/useUnsavedChanges'
import { describeStatus } from '../format'
import JobActions from './JobActions.vue'
import { apiFieldErrors, isNoAnswer, isNotFound, isOutdated, isQuestionsLocked } from './jobErrors'
import JobFields from './JobFields.vue'
import {
  checkJobForm,
  emptyJobForm,
  isJobFormChanged,
  toJobForm,
  updateJobForm,
  type JobForm,
} from './jobForm'
import { trackJobSave, waitForJobSave } from './jobSaves'
import JobQuestionsEditor from './JobQuestionsEditor.vue'
import { checkQuestions, haveChanged, toDrafts, type DraftQuestion } from './jobQuestions'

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

type Written = { offer: JobOfferInput; questions: JobQuestionsInput }

// What to say when the offer was saved and the next step was not.
const HALF_SAVED = {
  questions: {
    failed: 'Tu oferta quedó guardada, pero sin las preguntas. ',
    unanswered:
      'Tu oferta quedó guardada, pero no pudimos confirmar si se guardaron las preguntas. ',
  },
  publish: {
    failed: 'Tu oferta quedó guardada, pero sin publicar. ',
    unanswered: 'Tu oferta quedó guardada, pero no pudimos confirmar si se publicó. ',
  },
}

const LOST_QUESTIONS =
  'Lo que escribiste en las preguntas de tu oferta no se guardó: ya recibiste una postulación.'

const STILL_SAVING = 'Tus últimos cambios aún se están guardando. Espera un momento y reintenta.'

type Page = {
  // Null until the first save.
  job: JobOfferForEmployer | null
  form: JobForm | null
  // What a new offer starts with.
  blank: JobForm | null
  drafts: DraftQuestion[]
  missing: 'job' | 'profile' | null
  loadError: string | null
  errors: FieldErrors
  apiError: string | null
  running: Action | null
  // On the way to another screen.
  leaving: boolean
  deleted: boolean
}

function emptyPage(): Page {
  return reactive<Page>({
    job: null,
    form: null,
    blank: null,
    drafts: [],
    missing: null,
    loadError: null,
    errors: {},
    apiError: null,
    running: null,
    leaving: false,
    deleted: false,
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
  const session = currentSession()
  try {
    // With what was there before, saving again would undo the save that is on its way.
    const isSaved = !id || (await waitForJobSave(id))
    if (session !== currentSession()) return
    if (!isSaved) {
      current.loadError = STILL_SAVING
      return
    }
    const job = id ? await getJob(id) : null
    if (job) {
      current.form = toJobForm(job)
    } else {
      const { companyName } = await getOwnProfile()
      current.blank = emptyJobForm(companyName)
      current.form = emptyJobForm(companyName)
    }
    current.drafts = toDrafts(job?.questions ?? [])
    current.job = job
  } catch (error) {
    if (isNotFound(error)) current.missing = id ? 'job' : 'profile'
    else current.loadError = apiErrorMessage(error)
  }
}

// Something written that is not saved. A closed or deleted offer has nothing left to save.
function hasUnsaved(): boolean {
  const { job, form, blank, drafts, missing, deleted } = page.value
  const saved = job ? toJobForm(job) : blank
  if (!form || !saved || missing || deleted || job?.status === 'CLOSED') return false
  return isJobFormChanged(form, saved) || haveChanged(drafts, job?.questions ?? [])
}

// An object that says whether there is something to lose, because here the offer it is compared with
// arrives later and changes with each save.
useUnsavedChanges(
  {
    get hasUnsaved() {
      return hasUnsaved()
    },
  },
  computed(() => page.value.running !== null),
)

async function run(action: Action) {
  const current = page.value
  if (current.running || !current.form) return
  const { input, errors } = checkJobForm(current.form, current.job)
  const questions = checkQuestions(current.drafts)
  const isPause = action === 'pause'
  const statusBefore = current.job?.status
  const focused = document.activeElement
  current.leaving = false
  current.apiError = null
  current.errors = isPause ? {} : errors
  current.drafts = isPause
    ? current.drafts.map((draft) => ({ ...draft, error: undefined }))
    : questions.drafts

  const written = input && questions.input && { offer: input, questions: questions.input }
  if (isPause || written) {
    current.running = action
    // A new offer has no id until its first answer, and its questions are still to be saved.
    const sent: Promise<void> = send(current, action, isPause ? undefined : written, (id) =>
      trackJobSave(id, sent),
    )
    if (current.job) trackJobSave(current.job.id, sent)
    await sent
    current.running = null
  }
  if (current !== page.value) return

  await nextTick()
  if (focus('[aria-invalid="true"]')) return
  // Disabled and inert lose the focus. If it is elsewhere, the person took it there.
  if (!document.activeElement || document.activeElement === document.body) {
    // A new status is told under the title.
    const isNews = !current.apiError && current.job?.status !== statusBefore
    if (isNews || !(refocus(focused) || focus(`[data-action="${action}"]`))) focus('h1')
  }
  // Last, because focusing scrolls too, and after Enter in a field the reason is off screen.
  if (current.apiError) void showSaveError(root.value)
}

async function send(
  current: Page,
  action: Action,
  written: Written | undefined,
  onCreated: (id: string) => void,
) {
  const statusBefore = current.job?.status
  let saved = current.job
  let step: keyof typeof HALF_SAVED | null = null
  // Whoever signs in meanwhile must not get the notices, nor have the next request sent as theirs.
  const session = currentSession()
  try {
    if (written) {
      const isNew = !saved
      saved = await (saved ? updateJob(saved.id, written.offer) : createJob(written.offer))
      if (session !== currentSession()) return
      if (isNew) onCreated(saved.id)
      // All that is written is in it, as the API keeps it.
      current.form = toJobForm(saved)
      if (await show(current, saved)) return tellKept(action)
      // Before publishing, so that the offer is never seen without them.
      if (haveChanged(current.drafts, saved.questions)) {
        step = 'questions'
        const replaced = await replaceQuestions(saved.id, written.questions)
        if (session !== currentSession()) return
        receive(current, replaced)
      }
      step = 'publish'
    }
    if (saved && action !== 'save') {
      const status = action === 'publish' ? 'ACTIVE' : 'PAUSED'
      const changed = await changeJobStatus(saved.id, status)
      if (session !== currentSession()) return
      await show(current, changed)
    }
    toast.show(doneNotice(action, statusBefore, current.job?.status), 'success')
  } catch (error) {
    if (session !== currentSession()) return
    if (saved && isQuestionsLocked(error)) {
      receive(current, { ...saved, areQuestionsLocked: true })
      return tellKept(action)
    }
    let context = step ? HALF_SAVED[step][isNoAnswer(error) ? 'unanswered' : 'failed'] : ''
    if (step === 'questions' && action === 'publish') context += 'Todavía no la publicamos. '
    if (current === page.value) return explain(current, error, context)
    // On another screen, the notice has to say what it is about.
    const failed = action === 'pause' ? 'No pudimos pausar' : 'No guardamos'
    toast.show((context || `${failed} tu oferta. `) + apiErrorMessage(error), 'error')
  }
}

// After the notice about the questions, this one says what did happen.
function tellKept(action: Action) {
  const notice = 'Guardamos lo demás.'
  toast.show(action === 'publish' ? `${notice} Todavía no publicamos tu oferta.` : notice)
}

function doneNotice(action: Action, before?: JobStatus, after?: JobStatus): string {
  if (action === 'publish') return 'Publicamos tu oferta.'
  if (action === 'pause') return 'Pausamos la oferta.'
  if (after === 'DRAFT') return 'Guardamos el borrador.'
  const notice = 'Guardamos los cambios.'
  // Another tab may have paused or closed it meanwhile.
  if (!before || !after || before === after) return notice
  return `${notice} Esta oferta ahora está ${describeStatus(after).toLowerCase()}`
}

// True when it dropped written questions, which it tells by itself.
function receive(current: Page, job: JobOfferForEmployer): boolean {
  if (current.job && current.form) {
    updateJobForm(current.form, toJobForm(current.job), toJobForm(job))
  }
  // Like the fields, the questions nobody touched follow the offer. Equal ones are not replaced,
  // which would take the focus from them.
  const isWritten = haveChanged(current.drafts, current.job?.questions ?? [])
  const isDifferent = haveChanged(current.drafts, job.questions)
  // One added and left empty is no loss.
  const filled = current.drafts.filter(({ text }) => text.trim())
  const isLost = isWritten && job.areQuestionsLocked && haveChanged(filled, job.questions)
  if ((!isWritten || job.areQuestionsLocked) && isDifferent) {
    current.drafts = toDrafts(job.questions)
  }
  current.job = job
  if (isLost) toast.show(LOST_QUESTIONS, 'error')
  return isLost
}

async function show(current: Page, job: JobOfferForEmployer): Promise<boolean> {
  const isLost = receive(current, job)
  if (current === page.value && !current.leaving && props.id !== job.id) {
    // Replaced, so that going back does not open the empty form again.
    await router.replace({ name: 'employer.job.edit', params: { id: job.id } })
  }
  return isLost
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
    const job = await getJob(id)
    receive(current, job)
    const status = describeStatus(job.status).toLowerCase()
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

// False when it is gone or cannot take the focus.
function refocus(element: Element | null): boolean {
  if (!(element instanceof HTMLElement) || element === document.body) return false
  element.focus()
  return document.activeElement === element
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

// The button is about to go, so the focus waits in the title.
function retry() {
  focus('h1')
  void load()
}

async function onClosed(job: JobOfferForEmployer) {
  receive(page.value, job)
  await focusTitle()
}

function onDeleted() {
  page.value.deleted = true
  void router.replace({ name: 'employer.home' })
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
// Replacing the address after that would bring the person back.
onBeforeRouteLeave(() => {
  page.value.leaving = true
})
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
      @retry="retry"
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
      <!-- Inert while saving: what is written then would not be part of it. -->
      <JobFields
        v-model="page.form"
        :errors="page.errors"
        :saved="page.job"
        :inert="page.running !== null || undefined"
      >
        <template #questions>
          <JobQuestionsEditor v-model="page.drafts" :locked="page.job?.areQuestionsLocked" />
        </template>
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
      @deleted="onDeleted"
    />
  </div>
</template>
