<script setup lang="ts">
import { ref } from 'vue'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { useStillHere } from '../applications/useStillHere'
import { isNotFound } from './profileItems'

const props = defineProps<{
  title: string
  name: string
  remove: () => Promise<void>
  // Said somewhere else in the app, if the person left before it failed.
  failure: string
}>()
const emit = defineEmits<{ deleted: []; gone: []; close: [] }>()

const toast = useToast()
const isStillHere = useStillHere()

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
    await props.remove()
    emit('deleted')
  } catch (error) {
    if (!(await isStillHere())) {
      if (session === currentSession() && !isNotFound(error)) toast.show(props.failure, 'error')
    } else if (isNotFound(error)) emit('gone')
    else apiError.value = apiErrorMessage(error)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <AppModal :open="true" :title="title" @update:open="close">
    <SplitCard tone="soft">
      <p class="wrap-anywhere">
        Vas a borrar <strong class="font-semibold">{{ name }}</strong>. No podrás recuperarlo.
      </p>
      <FormAlert v-if="apiError" :message="apiError" class="-mx-6 -mb-4" />
      <template #actions>
        <AppButton variant="secondary" :disabled="deleting" @click="close">Cancelar</AppButton>
        <AppButton variant="danger" :loading="deleting" @click="confirm">Borrar</AppButton>
      </template>
    </SplitCard>
  </AppModal>
</template>
