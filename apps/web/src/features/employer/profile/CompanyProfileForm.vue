<script setup lang="ts">
import { EmployerProfileInputSchema, type EmployerProfile } from '@swipzen/shared/employer'
import { nextTick, onMounted, reactive, ref, useTemplateRef } from 'vue'
import { currentSession } from '../../../api/client'
import { saveOwnProfile } from '../../../api/employer/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppInput from '../../../components/ui/AppInput.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage, fieldErrors, type FieldErrors } from '../../auth/formErrors'
import { useStillHere } from '../../candidate/applications/useStillHere'
import { trackSave } from '../../candidate/profile/runningSaves'
import { showSaveError } from '../../candidate/profile/showSaveError'
import { useUnsavedChanges } from '../../candidate/profile/useUnsavedChanges'
import { isNoAnswer } from '../jobs/jobErrors'
import { useCloseOnBack } from './useCloseOnBack'

const props = defineProps<{ profile: EmployerProfile | null }>()
const emit = defineEmits<{ saved: [profile: EmployerProfile]; cancel: [] }>()

const toast = useToast()
const isStillHere = useStillHere()

const form = reactive({
  companyName: props.profile?.companyName ?? '',
  description: props.profile?.description ?? '',
  city: props.profile?.city ?? '',
  country: props.profile?.country ?? '',
  website: props.profile?.website ?? '',
  contactEmail: props.profile?.contactEmail ?? '',
  phone: props.profile?.phone ?? '',
})
const errors = ref<FieldErrors>({})
const apiError = ref<string | null>(null)
const submitting = ref(false)
const canDiscard = useUnsavedChanges(form, submitting)
useCloseOnBack({
  submitting,
  canDiscard,
  close: () => emit('cancel'),
  hasSheet: props.profile !== null,
})

const root = useTemplateRef<HTMLFormElement>('root')

function focus(selector: string) {
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}

onMounted(() => {
  // The button that opened the form is gone, so keyboard users would lose their place.
  if (props.profile) focus('input')
})

async function submit() {
  apiError.value = null
  const parsed = EmployerProfileInputSchema.safeParse(form)
  if (!parsed.success) {
    // An empty one only fails for lack of a contact, and for that the schema has its own message.
    const messages = form.contactEmail.trim() ? { contactEmail: 'Ingresa un correo válido.' } : {}
    errors.value = fieldErrors(parsed.error, messages)
    await nextTick()
    focus('[aria-invalid]')
    return
  }
  errors.value = {}

  const session = currentSession()
  submitting.value = true
  try {
    const saved = await trackSave(saveOwnProfile(parsed.data))
    // Whoever signed in meanwhile did not save anything.
    if (session === currentSession()) toast.show('Guardamos el perfil de tu empresa.', 'success')
    emit('saved', saved)
  } catch (error) {
    if (await isStillHere()) {
      apiError.value = apiErrorMessage(error)
      void showSaveError(root.value)
    } else if (session === currentSession()) {
      const failure = isNoAnswer(error) ? 'No sabemos si se guardó' : 'No guardamos'
      toast.show(`${failure} el perfil de tu empresa. ${apiErrorMessage(error)}`, 'error')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form ref="root" class="flex max-w-3xl flex-col gap-3.5" novalidate @submit.prevent="submit">
    <div class="flex flex-col gap-1.5 px-2 lg:px-0">
      <p v-if="!profile" class="max-w-prose">
        Cuéntales quiénes son a las personas que buscan trabajo. Lo necesitas para publicar ofertas.
      </p>
      <p class="text-sm text-ink-muted">Los campos con * son obligatorios.</p>
    </div>

    <SplitCard tone="fields">
      <AppInput
        v-model="form.companyName"
        label="Nombre de la empresa *"
        autocomplete="organization"
        maxlength="120"
        required
        :readonly="submitting"
        :error="errors.companyName"
      />
      <AppTextarea
        v-model="form.description"
        label="Descripción"
        hint="Qué hacen y cómo es trabajar con ustedes."
        maxlength="2000"
        :rows="5"
        :readonly="submitting"
        :error="errors.description"
      />
      <div class="grid gap-x-1 @min-[20rem]:grid-cols-2">
        <AppInput
          v-model="form.city"
          label="Ciudad"
          maxlength="100"
          :readonly="submitting"
          :error="errors.city"
        />
        <AppInput
          v-model="form.country"
          label="País"
          maxlength="100"
          :readonly="submitting"
          :error="errors.country"
        />
      </div>
      <AppInput
        v-model="form.website"
        label="Sitio web"
        type="url"
        :hint="errors.website ? undefined : 'La dirección completa, con https://'"
        maxlength="300"
        :readonly="submitting"
        :error="errors.website"
      />
    </SplitCard>

    <section class="pt-3">
      <h2 class="px-6 text-lg font-semibold lg:px-0">Contacto</h2>
      <p class="mt-1 mb-3 max-w-prose px-6 text-ink-muted lg:px-0">
        El correo y el teléfono solo los ven las personas con las que haces Match. Completa al menos
        uno, para que puedan contactarte.
      </p>
      <SplitCard tone="fields">
        <AppInput
          v-model="form.contactEmail"
          label="Correo de contacto"
          type="email"
          maxlength="254"
          :readonly="submitting"
          :error="errors.contactEmail"
        />
        <AppInput
          v-model="form.phone"
          label="Teléfono"
          type="tel"
          maxlength="20"
          :readonly="submitting"
          :error="errors.phone"
        />
        <!-- Next to the button and not on top, which on a phone is off screen when saving. -->
        <FormAlert v-if="apiError" :message="apiError" class="mt-1" />
        <template #actions>
          <AppButton
            v-if="profile"
            variant="secondary"
            :disabled="submitting"
            @click="emit('cancel')"
          >
            Cancelar
          </AppButton>
          <AppButton type="submit" :loading="submitting">Guardar perfil</AppButton>
        </template>
      </SplitCard>
    </section>
    <p v-if="!profile" class="px-6 text-sm text-ink-muted lg:px-0">
      Al guardar podrás subir tu logo y una imagen.
    </p>
  </form>
</template>
