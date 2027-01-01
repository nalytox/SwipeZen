<script setup lang="ts">
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { withdrawApplication } from '../../../api/candidate/applications'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { hasChanged } from './hasChanged'
import { useStillHere } from './useStillHere'

const props = defineProps<{ application: ApplicationForCandidate }>()
const emit = defineEmits<{
  withdrawn: [application: ApplicationForCandidate]
  changed: []
  // After an error the withdrawal may have arrived anyway: only the API knows.
  close: [isUncertain: boolean]
}>()

const toast = useToast()
const isStillHere = useStillHere()
const warningId = useId()
const confirmButton = useTemplateRef('confirmButton')
const apiError = ref<string | null>(null)
const sending = ref(false)

const words = computed(() =>
  props.application.status === 'ACCEPTED'
    ? { title: 'Declinar oferta', action: 'Declinar' }
    : { title: 'Retirar postulación', action: 'Retirar' },
)

function close() {
  if (!sending.value) emit('close', apiError.value !== null)
}

async function confirm() {
  if (sending.value) return
  apiError.value = null
  sending.value = true
  const session = currentSession()
  try {
    emit('withdrawn', await withdrawApplication(props.application.id))
  } catch (error) {
    if (!(await isStillHere())) {
      if (session === currentSession()) notifyFailure(error)
      return
    }
    if (hasChanged(error)) {
      emit('changed')
      return
    }
    apiError.value = apiErrorMessage(error)
    sending.value = false
    await nextTick()
    // The dialog kept the focus while the button was disabled, unless the person moved it.
    const button: HTMLElement | undefined = confirmButton.value?.$el
    if (document.activeElement?.matches('[role="dialog"]')) button?.focus()
  }
}

// The person is already somewhere else in the app.
function notifyFailure(error: unknown) {
  const title = `«${props.application.jobOffer.title}»`
  toast.show(
    hasChanged(error)
      ? `Tu postulación a ${title} ya había cambiado.`
      : `No sabemos si se retiró tu postulación a ${title}. Revísala en Postulaciones.`,
    'error',
  )
}
</script>

<template>
  <AppModal :open="true" :title="words.title" @update:open="close">
    <SplitCard tone="soft" class="*:first:px-[24px]!">
      <p :id="warningId" class="wrap-anywhere">
        Vas a retirar tu postulación a
        <strong class="font-semibold">{{ application.jobOffer.title }}</strong> de
        {{ application.jobOffer.companyName }} y no podrás volver a postular a esta oferta.
      </p>
      <FormAlert v-if="apiError" :message="apiError" class="-mx-[24px] -mb-4 px-[24px]!" />
      <template #actions>
        <AppButton variant="secondary" :disabled="sending" @click="close">Cancelar</AppButton>
        <AppButton
          ref="confirmButton"
          :aria-describedby="warningId"
          :loading="sending"
          @click="confirm"
        >
          {{ words.action }}
        </AppButton>
      </template>
    </SplitCard>
  </AppModal>
</template>
