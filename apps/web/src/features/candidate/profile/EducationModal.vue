<script setup lang="ts">
import { EducationInputSchema, type Education } from '@swipzen/shared/candidate'
import { nextTick, reactive, ref, useTemplateRef } from 'vue'
import { createEducation, updateEducation } from '../../../api/candidate/profile'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppInput from '../../../components/ui/AppInput.vue'
import AppModal from '../../../components/ui/AppModal.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage, fieldErrors, type FieldErrors } from '../../auth/formErrors'
import { useStillHere } from '../applications/useStillHere'
import { isNotFound } from './profileItems'

const props = defineProps<{ education: Education | null }>()
const emit = defineEmits<{ saved: [education: Education]; gone: []; close: [] }>()

const toast = useToast()
const isStillHere = useStillHere()

const form = reactive({
  degree: props.education?.degree ?? '',
  institution: props.education?.institution ?? '',
  field: props.education?.field ?? '',
  startDate: props.education?.startDate ?? '',
  endDate: props.education?.endDate ?? '',
})
const initial = JSON.stringify(form)
const errors = ref<FieldErrors>({})
const apiError = ref<string | null>(null)
const submitting = ref(false)

const root = useTemplateRef<HTMLFormElement>('root')

// Closing while it saves would lose what was written if the API then fails.
function close() {
  if (!submitting.value) emit('close')
}

// Escape, the backdrop or the X can be an accident, unlike the cancel button.
function dismiss() {
  const isUntouched = JSON.stringify(form) === initial
  if (submitting.value || isUntouched || window.confirm('¿Descartar lo que escribiste?')) close()
}

async function submit() {
  if (submitting.value) return
  apiError.value = null
  const parsed = EducationInputSchema.safeParse(form)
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
    const saved = props.education
      ? await updateEducation(props.education.id, parsed.data)
      : await createEducation(parsed.data)
    // Whoever signed in meanwhile did not save anything.
    if (session === currentSession()) {
      toast.show(props.education ? 'Guardamos los cambios.' : 'Agregamos tu formación.', 'success')
    }
    emit('saved', saved)
  } catch (error) {
    const message = apiErrorMessage(error)
    if (!(await isStillHere())) {
      if (session === currentSession()) {
        toast.show(`No guardamos tu formación. ${message}`, 'error')
      }
    } else if (props.education && isNotFound(error)) emit('gone')
    else apiError.value = message
  } finally {
    submitting.value = false
  }
  if (apiError.value) {
    // The button lost the focus while it was disabled.
    await nextTick()
    root.value?.querySelector<HTMLElement>('[type="submit"]')?.focus()
  }
}
</script>

<template>
  <AppModal
    :open="true"
    :title="education ? 'Editar formación' : 'Agregar formación'"
    @update:open="dismiss"
  >
    <form ref="root" novalidate @submit.prevent="submit">
      <p class="mb-3.5 px-2 text-sm text-ink-muted">Los campos con * son obligatorios.</p>
      <SplitCard tone="fields">
        <AppInput
          v-model="form.degree"
          label="Título o curso *"
          maxlength="120"
          required
          :error="errors.degree"
        />
        <AppInput
          v-model="form.institution"
          label="Institución *"
          maxlength="120"
          required
          :error="errors.institution"
        />
        <AppInput
          v-model="form.field"
          label="Área de estudio"
          maxlength="120"
          :error="errors.field"
        />
        <AppInput
          v-model="form.startDate"
          label="Inicio *"
          type="date"
          required
          :error="errors.startDate"
        />
        <AppInput
          v-model="form.endDate"
          label="Término"
          name="endDate"
          type="date"
          hint="Déjalo vacío si sigues estudiando."
          :error="errors.endDate"
        />
        <FormAlert v-if="apiError" :message="apiError" class="mt-1" />
        <template #actions>
          <AppButton variant="secondary" :disabled="submitting" @click="close">Cancelar</AppButton>
          <AppButton type="submit" :loading="submitting">Guardar</AppButton>
        </template>
      </SplitCard>
    </form>
  </AppModal>
</template>
