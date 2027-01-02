<script setup lang="ts">
import { COVER_LETTER_MAX } from '@swipzen/shared/candidate'
import type { JobOfferPublic } from '@swipzen/shared/common'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import {
  useRoute,
  useRouter,
  type RouteLocationNormalized,
  type RouteLocationRaw,
} from 'vue-router'
import { getPending } from '../../../api/candidate/feed'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppCard from '../../../components/ui/AppCard.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import ChoiceGroup from '../../../components/ui/ChoiceGroup.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast, type ToastKind } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { saveDecision, sendApplication } from '../deck/decisions'
import { swipeFailure } from '../deck/swipeFailure'
import { isFocusLost } from '../isFocusLost'
import { LAST_STEP, useApplyDraftStore } from './applyDraft'
import { applyFailure, mayHaveArrived, type ApplyFailure } from './applyFailure'
import { useStillHere } from './useStillHere'

const props = defineProps<{
  offer: JobOfferPublic
  resumeName: string
  questionsChanged: boolean
}>()
const emit = defineEmits<{
  sent: []
  // The failures that this screen cannot solve. The message is the one of the API.
  failed: [failure: Exclude<ApplyFailure, 'unsent'>, message: string]
}>()

const STEPS = [
  { id: 'questions' },
  { id: 'review', title: 'Revisa tus respuestas' },
  { id: 'letter', title: 'Carta de interés' },
  { id: 'summary', title: 'Resumen' },
  { id: 'confirm', title: 'Confirma tu postulación' },
] as const
// Up to the limit of D-011.
const NUMBERS = 'Dos Tres Cuatro Cinco Seis Siete Ocho Nueve Diez'.split(' ')
const ANSWERS: { value: 'no' | 'yes'; label: string }[] = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Sí' },
]
const listFormat = new Intl.ListFormat('es')

const route = useRoute()
const router = useRouter()
const toast = useToast()
const isStillHere = useStillHere()
const root = useTemplateRef<HTMLElement>('root')

const draft = useApplyDraftStore().open(props.offer.id)

const texts = Object.fromEntries(props.offer.questions.map(({ id, text }) => [id, text]))
const answeredTexts = draft.initial?.questions ?? texts
const sorted = (list: Record<string, string>) => JSON.stringify(Object.values(list).toSorted())
const isOnlyOnce = (text: string, list: Record<string, string>) =>
  Object.values(list).filter((other) => other === text).length === 1

// By text when the id is not the same one: each time the company saves its questions, all of them
// get a new id. An answer to another text says nothing about this one, even if the id is the same,
// and between two with the same text there is no way to know which one was answered.
function savedAnswer(id: string, text: string) {
  const saved = draft.initial?.answers ?? {}
  if (answeredTexts[id] === text) return saved[id]
  if (!isOnlyOnce(text, texts) || !isOnlyOnce(text, answeredTexts)) return undefined
  return Object.entries(saved).find(([answeredId]) => answeredTexts[answeredId] === text)?.[1]
}
const answers = ref<Record<string, boolean>>({})
for (const [id, text] of Object.entries(texts)) {
  const answer = savedAnswer(id, text)
  if (answer !== undefined) answers.value[id] = answer
}

// Nobody gets past the questions without the required ones, so one that is missing is new.
const lacksRequired = props.offer.questions.some(
  ({ id, isRequired }) => isRequired && answers.value[id] === undefined,
)
const haveChanged =
  sorted(texts) !== sorted(answeredTexts) ||
  Object.keys(answers.value).length < Object.keys(draft.initial?.answers ?? {}).length ||
  ((draft.initial?.step ?? 0) > 0 && lacksRequired)
const coverLetter = shallowRef(draft.initial?.coverLetter ?? '')
const showMissing = shallowRef(false)
const showChanged = shallowRef(props.questionsChanged || haveChanged)
const sending = shallowRef(false)
const sendError = shallowRef<string | null>(null)
let isLeaving = false
// Going on to another step while it saves means that they changed their mind.
let wantsToLeave = false

const questions = computed(() =>
  props.offer.questions
    .toSorted((a, b) => a.position - b.position)
    .map((question) => {
      const answer = answers.value[question.id]
      return {
        ...question,
        answer,
        choice: answer === undefined ? null : answer ? ('yes' as const) : ('no' as const),
        answerText: answer === undefined ? 'Sin responder' : answer ? 'Sí' : 'No',
        isMissing: question.isRequired && answer === undefined,
      }
    }),
)
const missingCount = computed(() => questions.value.filter(({ isMissing }) => isMissing).length)

// The company may have changed the questions since the draft was saved.
const stepIndex = shallowRef(haveChanged || missingCount.value > 0 ? 0 : (draft.initial?.step ?? 0))
const step = computed(() => STEPS[stepIndex.value]!)
const isLastStep = computed(() => stepIndex.value === LAST_STEP)

const header = computed(() => {
  if (step.value.id !== 'questions') {
    return {
      title: step.value.title,
      description: `Paso ${stepIndex.value + 1} de ${STEPS.length}`,
    }
  }
  const count = questions.value.length
  if (count === 0) return { title: 'Sin preguntas' }
  const { companyName } = props.offer
  if (count === 1) return { title: 'Una pregunta', description: `La hace ${companyName}.` }
  return {
    title: `${NUMBERS[count - 2] ?? count} preguntas`,
    description: `Las hace ${companyName}.`,
  }
})

const submitLabel = computed(() => {
  if (isLastStep.value) return 'Confirmar postulación'
  if (missingCount.value === 0) return 'Siguiente'
  return missingCount.value === 1
    ? 'Te falta una respuesta'
    : `Te faltan ${missingCount.value} respuestas`
})

const shared = computed(() =>
  listFormat.format([
    'tu perfil',
    'tu CV',
    ...(questions.value.some(({ answer }) => answer !== undefined) ? ['tus respuestas'] : []),
    ...(coverLetter.value.trim() ? ['tu carta'] : []),
  ]),
)

function save() {
  draft.save({
    step: stepIndex.value,
    answers: { ...answers.value },
    coverLetter: coverLetter.value,
    questions: texts,
  })
}
watch([stepIndex, answers, coverLetter], save, { deep: true })

async function focus(selector: string) {
  await nextTick()
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}

async function goTo(index: number) {
  wantsToLeave = false
  stepIndex.value = index
  showChanged.value = false
  sendError.value = null
  // Focus on the title makes a screen reader announce the new step.
  await focus('h1')
}

// The button stays in place between steps, so a double click would also confirm the next one.
function ignoreDoubleClick(event: MouseEvent) {
  if (event.detail > 1) event.preventDefault()
}

async function next() {
  if (missingCount.value > 0) {
    showMissing.value = true
    await focus('[data-missing] input')
  } else if (isLastStep.value) {
    await send()
  } else {
    await goTo(stepIndex.value + 1)
  }
}

// The offer may not be in that list yet: someone who comes from Perfil, or straight from the address,
// has not saved it.
async function later() {
  wantsToLeave = true
  if (isLeaving) return
  isLeaving = true
  const session = currentSession()
  const { id, title } = props.offer
  let destination = { name: 'candidate.pending', query: {} }
  try {
    const pending = await getPending()
    // It would be saved for whoever signed in meanwhile.
    if (session !== currentSession()) return
    if (!pending.some(({ offer }) => offer.id === id)) await saveDecision(id, 'RIGHT')
  } catch (error) {
    const isHere = await isStillHere()
    if (session !== currentSession()) return
    const { kind, notice } = swipeFailure(error, title, isHere)
    toast.show(notice, kind === 'decided' ? 'info' : 'error')
    if (kind === 'unsaved') {
      isLeaving = false
      return
    }
    destination = { name: 'candidate.home', query: route.query }
  }
  if (!(await isStillHere()) || session !== currentSession()) return
  if (wantsToLeave) await leaveTo(destination)
  isLeaving = false
}

async function leaveTo(destination: RouteLocationRaw) {
  // They may also change their mind while it downloads. Only this navigation is cancelled, and not
  // one that they start meanwhile, even to the same screen.
  let own: RouteLocationNormalized | null = null
  const stops = [
    router.beforeEach((to) => {
      own ??= to
    }),
    router.beforeResolve((to) => to !== own || wantsToLeave),
  ]
  try {
    await router.push(destination)
  } catch {
    // Its download failed.
    if (wantsToLeave && (await isStillHere())) {
      toast.show('No pudimos abrir la pantalla. Inténtalo de nuevo.', 'error')
    }
  } finally {
    for (const stop of stops) stop()
  }
}

async function send() {
  if (sending.value) return
  sending.value = true
  sendError.value = null
  try {
    // Built from the questions of the offer: the draft may answer one that is no longer there.
    await sendApplication({
      jobOfferId: props.offer.id,
      answers: questions.value.flatMap(({ id, answer }) =>
        answer === undefined ? [] : [{ questionId: id, answer }],
      ),
      coverLetter: coverLetter.value.trim() || null,
    })
  } catch (error) {
    await onFailure(error)
    return
  }
  draft.remove()
  if (await isStillHere()) emit('sent')
  else notify(`Enviamos tu postulación a «${props.offer.title}».`, 'success')
}

async function onFailure(error: unknown) {
  const failure = applyFailure(error)
  if (failure === 'duplicate' || failure === 'unavailable') draft.remove()
  if (!(await isStillHere())) {
    notifyFailure(failure, mayHaveArrived(error))
    return
  }
  if (failure === 'unsent') {
    // Before the button is enabled again.
    const movesFocus = isFocusLost()
    sending.value = false
    const notice = mayHaveArrived(error)
      ? 'No sabemos si se envió tu postulación.'
      : 'No pudimos enviar tu postulación.'
    sendError.value = `${notice} ${apiErrorMessage(error)}`
    if (movesFocus) await focus('[type="submit"]')
    return
  }
  if (failure === 'questions') {
    stepIndex.value = 0
    // Now and not with the watcher, because the offer is about to load again without this screen.
    save()
  }
  emit('failed', failure, apiErrorMessage(error))
}

// The person is already somewhere else in the app.
function notify(message: string, kind: ToastKind) {
  if (draft.isSameAccount()) toast.show(message, kind)
}

function notifyFailure(failure: ApplyFailure, isUncertain: boolean) {
  const title = `«${props.offer.title}»`
  // It may be one that they withdrew.
  if (failure === 'duplicate') notify(`Ya habías postulado a ${title}.`, 'info')
  else if (failure === 'unavailable') notify(`${title} ya no está disponible.`, 'error')
  else if (isUncertain) {
    notify(`No sabemos si se envió tu postulación a ${title}. Revísala en Postulaciones.`, 'error')
  } else notify(`No pudimos enviar tu postulación a ${title}.`, 'error')
}
</script>

<template>
  <div ref="root" class="flex grow flex-col">
    <PageHeader v-bind="header">
      <button v-if="step.id === 'questions'" type="button" class="link-quiet" @click="later">
        Más tarde
      </button>
    </PageHeader>

    <!-- The sides of the blocks are in px: with a large text, in rem they would leave no room for a
         word like "experiencia". -->
    <form
      class="flex grow flex-col gap-3.5 [&_legend]:px-[24px]!"
      novalidate
      @submit.prevent="next"
    >
      <template v-if="step.id === 'questions'">
        <FormAlert
          v-if="showChanged"
          class="rounded-block px-[24px]!"
          message="La empresa cambió las preguntas. Revisa tus respuestas."
        />
        <AppCard v-if="questions.length === 0" as="p" class="px-[24px]!">
          Esta oferta no tiene preguntas. Puedes continuar.
        </AppCard>
        <ChoiceGroup
          v-for="question in questions"
          :key="question.id"
          :model-value="question.choice"
          :legend="question.isRequired ? question.text : `${question.text} (opcional)`"
          :options="ANSWERS"
          :error="
            showMissing && question.isMissing ? 'Responde esta pregunta para continuar.' : undefined
          "
          :data-missing="question.isMissing || undefined"
          @update:model-value="answers[question.id] = $event === 'yes'"
        />
      </template>

      <template v-else-if="step.id === 'review'">
        <AppCard v-if="questions.length === 0" as="p" class="px-[24px]!"
          >No hay respuestas que revisar.</AppCard
        >
        <AppCard v-else class="px-[24px]!">
          <p class="text-ink-muted">Si algo no está bien, vuelve al paso anterior.</p>
          <dl class="mt-4 flex flex-col gap-3">
            <div
              v-for="question in questions"
              :key="question.id"
              class="flex flex-wrap justify-between gap-x-7 gap-y-1"
            >
              <dt class="min-w-0 flex-1 basis-44">{{ question.text }}</dt>
              <dd class="font-bold">{{ question.answerText }}</dd>
            </div>
          </dl>
        </AppCard>
      </template>

      <SplitCard v-else-if="step.id === 'letter'" tone="fields">
        <!-- Without its negative margin, the text would scroll over the hint. -->
        <AppTextarea
          v-model="coverLetter"
          class="mb-0!"
          label="Cuenta por qué te interesa esta oferta (opcional)"
          :hint="`${coverLetter.length} de ${COVER_LETTER_MAX} caracteres`"
          :maxlength="COVER_LETTER_MAX"
          :rows="8"
        />
      </SplitCard>

      <AppCard
        v-else-if="step.id === 'summary'"
        as="dl"
        class="flex flex-col gap-4 px-[24px]! [&_dt]:text-xs [&_dt]:text-ink-muted"
      >
        <div>
          <dt>Oferta</dt>
          <dd class="font-semibold">{{ offer.title }}</dd>
          <dd>{{ offer.companyName }}</dd>
        </div>
        <div v-if="questions.length > 0">
          <dt>Respuestas</dt>
          <dd v-for="question in questions" :key="question.id">
            {{ question.text }} <strong class="font-semibold">{{ question.answerText }}</strong>
          </dd>
        </div>
        <div>
          <dt>Carta de interés</dt>
          <dd class="wrap-anywhere whitespace-pre-line">{{ coverLetter.trim() || 'Sin carta' }}</dd>
        </div>
        <div>
          <dt>CV</dt>
          <dd class="wrap-anywhere">{{ resumeName }}</dd>
        </div>
      </AppCard>

      <AppCard v-else as="p" class="px-[24px]!">
        Al confirmar, {{ offer.companyName }} podrá ver {{ shared }}. El correo y el teléfono de tu
        perfil solo se comparten si hay un Match, pero tu CV se ve completo.
      </AppCard>

      <FormAlert v-if="sendError" class="rounded-block px-[24px]!" :message="sendError" />

      <!-- At the end of the screen on a phone, as in the design. -->
      <div class="flex flex-wrap gap-3.5 *:flex-1 *:px-2.5 max-lg:mt-auto">
        <AppButton
          v-if="stepIndex > 0"
          variant="secondary"
          :disabled="sending"
          @click="goTo(stepIndex - 1)"
        >
          Anterior
        </AppButton>
        <AppButton
          type="submit"
          class="grow-[1.7]!"
          :class="{ 'text-ink-muted!': missingCount > 0 }"
          :variant="missingCount > 0 ? 'secondary' : 'primary'"
          :loading="sending"
          @click="ignoreDoubleClick"
        >
          {{ submitLabel }}
        </AppButton>
      </div>
    </form>
  </div>
</template>
