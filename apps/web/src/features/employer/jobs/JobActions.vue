<script setup lang="ts">
import type { JobOfferForEmployer } from '@swipzen/shared/employer'
import { computed, ref, useId, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { currentSession } from '../../../api/client'
import { changeJobStatus, deleteJob } from '../../../api/employer/jobs'
import AppButton from '../../../components/ui/AppButton.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { useStillHere } from '../../candidate/applications/useStillHere'
import { isNoAnswer, isOutdated } from './jobErrors'

const props = defineProps<{ job: JobOfferForEmployer; disabled: boolean }>()
const emit = defineEmits<{ closed: [job: JobOfferForEmployer]; deleted: []; outdated: [] }>()

const QUESTIONS = {
  close: {
    action: 'Cerrar oferta',
    text: 'Dejará de aparecer en Explorar y no se puede volver a abrir.',
    variant: 'primary',
    failed: 'No pudimos cerrar tu oferta.',
    unanswered: 'No sabemos si se cerró tu oferta.',
  },
  delete: {
    action: 'Eliminar oferta',
    text: 'Desaparece de tus ofertas y de Explorar. No se puede deshacer.',
    variant: 'danger',
    failed: 'No pudimos eliminar tu oferta.',
    unanswered: 'No sabemos si se eliminó tu oferta.',
  },
} as const

const toast = useToast()
const textId = useId()
const isStillHere = useStillHere()
const route = useRoute()
const root = useTemplateRef<HTMLElement>('root')

const asking = ref<keyof typeof QUESTIONS | null>(null)
const running = ref(false)
const apiError = ref<string | null>(null)

const canClose = computed(() => ['ACTIVE', 'PAUSED'].includes(props.job.status))

const text = computed(() => {
  if (!asking.value) return ''
  if (asking.value === 'close' || !props.job.areQuestionsLocked) return QUESTIONS[asking.value].text
  // The questions lock with the first application.
  return 'Desaparece de tus ofertas y de Explorar, y no se puede deshacer. Quienes aún esperan tu respuesta quedarán como no seleccionados.'
})

function ask(question: keyof typeof QUESTIONS) {
  apiError.value = null
  asking.value = question
}

function dismiss() {
  if (!running.value) asking.value = null
}

// The first save of a new offer changes the name of the route, and useStillHere takes it for leaving.
async function isOnScreen() {
  return (await isStillHere()) || (root.value !== null && route.params.id === props.job.id)
}

async function confirm() {
  const question = asking.value
  if (running.value || !question) return
  apiError.value = null
  running.value = true
  // The person may leave, sign out and in again while it is on its way.
  const session = currentSession()
  try {
    if (question === 'close') {
      const closed = await changeJobStatus(props.job.id, 'CLOSED')
      if (session !== currentSession()) return
      toast.show('Cerramos la oferta.', 'success')
      emit('closed', closed)
    } else {
      await deleteJob(props.job.id)
      if (session !== currentSession()) return
      toast.show('Eliminamos la oferta.', 'success')
      emit('deleted')
    }
    asking.value = null
  } catch (error) {
    if (!(await isOnScreen())) {
      // The dialog is gone with the screen.
      if (session !== currentSession()) return
      const { failed, unanswered } = QUESTIONS[question]
      toast.show(`${isNoAnswer(error) ? unanswered : failed} ${apiErrorMessage(error)}`, 'error')
    } else if (isOutdated(error)) {
      asking.value = null
      emit('outdated')
    } else {
      apiError.value = apiErrorMessage(error)
    }
  } finally {
    running.value = false
  }
}
</script>

<template>
  <div ref="root" class="flex flex-wrap gap-x-6 gap-y-3.5">
    <AppButton v-if="canClose" variant="ghost" :disabled="disabled" @click="ask('close')">
      Cerrar oferta
    </AppButton>
    <AppButton variant="ghost" :disabled="disabled" @click="ask('delete')">
      Eliminar oferta
    </AppButton>

    <AppModal v-if="asking" :open="true" :title="QUESTIONS[asking].action" @update:open="dismiss">
      <SplitCard tone="soft">
        <p :id="textId">{{ text }}</p>
        <FormAlert v-if="apiError" :message="apiError" class="-mx-6 -mb-4" />
        <template #actions>
          <AppButton variant="secondary" :disabled="running" @click="dismiss">Cancelar</AppButton>
          <AppButton
            :variant="QUESTIONS[asking].variant"
            :loading="running"
            :aria-describedby="textId"
            @click="confirm"
          >
            {{ QUESTIONS[asking].action }}
          </AppButton>
        </template>
      </SplitCard>
    </AppModal>
  </div>
</template>
