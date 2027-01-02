<script setup lang="ts">
import { ExperienceInputSchema, type Experience } from '@swipzen/shared/candidate'
import { nextTick, reactive, ref, useTemplateRef } from 'vue'
import { createExperience, updateExperience } from '../../../api/candidate/profile'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppInput from '../../../components/ui/AppInput.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { fieldErrors, type FieldErrors } from '../../auth/formErrors'
import { useStillHere } from '../applications/useStillHere'
import { isNotFound } from './profileItems'
import { trackSave } from './runningSaves'
import { saveFailure } from './saveFailure'
import { showSaveError } from './showSaveError'
import { useUnsavedChanges } from './useUnsavedChanges'

const props = defineProps<{ experience: Experience | null }>()
const emit = defineEmits<{ saved: [experience: Experience]; gone: []; close: [] }>()

const UNSURE = 'No sabemos si se guardó tu experiencia.'

const toast = useToast()
const isStillHere = useStillHere()

const form = reactive({
  position: props.experience?.position ?? '',
  company: props.experience?.company ?? '',
  startDate: props.experience?.startDate ?? '',
  endDate: props.experience?.endDate ?? '',
  description: props.experience?.description ?? '',
})
const errors = ref<FieldErrors>({})
const apiError = ref<string | null>(null)
// Read-only fields and not disabled while it saves: they keep the focus and what was written.
const submitting = ref(false)
const canDiscard = useUnsavedChanges(form, submitting)

const root = useTemplateRef<HTMLFormElement>('root')

// Closing while it saves would lose what was written if the API then fails.
function close() {
  if (!submitting.value) emit('close')
}

// Escape, the backdrop or the X can be an accident, unlike the cancel button.
function dismiss() {
  if (submitting.value || canDiscard()) close()
}

async function submit() {
  if (submitting.value) return
  apiError.value = null
  const parsed = ExperienceInputSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  // A half-written date has an empty value, which here would mean "until today".
  if (root.value?.querySelector<HTMLInputElement>('[name="endDate"]')?.validity.badInput) {
    errors.value.endDate = 'Escribe una fecha válida.'
  }
  if (!parsed.success || errors.value.endDate) {
    await nextTick()
    root.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }

  const session = currentSession()
  submitting.value = true
  try {
    const saved = props.experience
      ? await trackSave(updateExperience(props.experience.id, parsed.data))
      : await trackSave(createExperience(parsed.data))
    // Whoever signed in meanwhile did not save anything.
    if (session === currentSession()) {
      toast.show(
        props.experience ? 'Guardamos los cambios.' : 'Agregamos tu experiencia.',
        'success',
      )
    }
    emit('saved', saved)
  } catch (error) {
    if (!(await isStillHere())) {
      if (session === currentSession()) {
        toast.show(saveFailure(error, UNSURE, 'No guardamos tu experiencia.'), 'error')
      }
    } else if (props.experience && isNotFound(error)) emit('gone')
    else {
      apiError.value = saveFailure(error, UNSURE)
      void showSaveError(root.value)
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AppModal
    :open="true"
    :title="experience ? 'Editar experiencia' : 'Agregar experiencia'"
    @update:open="dismiss"
  >
    <form ref="root" novalidate @submit.prevent="submit">
      <p class="mb-3.5 px-2 text-sm text-ink-muted">Los campos con * son obligatorios.</p>
      <SplitCard tone="fields">
        <AppInput
          v-model="form.position"
          label="Cargo *"
          maxlength="120"
          required
          :readonly="submitting"
          :error="errors.position"
        />
        <AppInput
          v-model="form.company"
          label="Empresa *"
          maxlength="120"
          required
          :readonly="submitting"
          :error="errors.company"
        />
        <AppInput
          v-model="form.startDate"
          label="Inicio *"
          type="date"
          required
          :readonly="submitting"
          :error="errors.startDate"
        />
        <AppInput
          v-model="form.endDate"
          label="Término"
          name="endDate"
          type="date"
          hint="Déjalo vacío si sigues ahí."
          :readonly="submitting"
          :error="errors.endDate"
        />
        <AppTextarea
          v-model="form.description"
          label="Descripción"
          maxlength="2000"
          :readonly="submitting"
          :error="errors.description"
        />
        <FormAlert v-if="apiError" :message="apiError" class="mt-1 scroll-mb-4" />
        <template #actions>
          <AppButton variant="secondary" :disabled="submitting" @click="close">Cancelar</AppButton>
          <AppButton type="submit" :loading="submitting">Guardar</AppButton>
        </template>
      </SplitCard>
    </form>
  </AppModal>
</template>
