<script setup lang="ts">
import { nextTick, ref, useId, useTemplateRef } from 'vue'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { useStillHere } from '../applications/useStillHere'
import { isNotFound } from './profileItems'
import { trackSave } from './runningSaves'
import { mayHaveArrived, saveFailure } from './saveFailure'

const props = defineProps<{ title: string; name: string; remove: () => Promise<void> }>()
const emit = defineEmits<{ deleted: []; gone: []; close: [] }>()

const toast = useToast()
const isStillHere = useStillHere()

const warningId = useId()
const confirmButton = useTemplateRef('confirmButton')
const apiError = ref<string | null>(null)
const deleting = ref(false)

function close() {
  if (!deleting.value) emit('close')
}

async function confirm() {
  if (deleting.value) return
  apiError.value = null
  deleting.value = true
  const session = currentSession()
  try {
    await trackSave(props.remove())
    emit('deleted')
  } catch (error) {
    if (!(await isStillHere())) {
      // The person is already somewhere else in the app.
      if (session === currentSession() && !isNotFound(error)) {
        const notice = mayHaveArrived(error)
          ? `No sabemos si se borró «${props.name}». Revísalo en Perfil.`
          : `No borramos «${props.name}». ${apiErrorMessage(error)}`
        toast.show(notice, 'error')
      }
    } else if (isNotFound(error)) emit('gone')
    else apiError.value = saveFailure(error, 'No sabemos si se borró.')
  } finally {
    deleting.value = false
  }
  if (apiError.value) {
    await nextTick()
    // The dialog kept the focus while the button was disabled, unless the person moved it.
    const button: HTMLElement | undefined = confirmButton.value?.$el
    if (document.activeElement?.matches('[role="dialog"]')) button?.focus()
  }
}
</script>

<template>
  <AppModal :open="true" :title="title" @update:open="close">
    <SplitCard tone="soft">
      <p :id="warningId" class="wrap-anywhere">
        Vas a borrar <strong class="font-semibold">{{ name }}</strong>. No podrás recuperarlo.
      </p>
      <FormAlert v-if="apiError" :message="apiError" class="-mx-6 -mb-4" />
      <template #actions>
        <AppButton variant="secondary" :disabled="deleting" @click="close">Cancelar</AppButton>
        <AppButton
          ref="confirmButton"
          variant="danger"
          :aria-describedby="warningId"
          :loading="deleting"
          @click="confirm"
          >Borrar</AppButton
        >
      </template>
    </SplitCard>
  </AppModal>
</template>
