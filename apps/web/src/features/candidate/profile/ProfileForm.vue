<script setup lang="ts">
import {
  CandidateProfileInputSchema,
  MAX_SKILLS,
  type CandidateProfile,
} from '@swipzen/shared/candidate'
import { JOB_CATEGORIES } from '@swipzen/shared/common'
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef } from 'vue'
import { saveOwnProfile } from '../../../api/candidate/profile'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppInput from '../../../components/ui/AppInput.vue'
import AppSelect from '../../../components/ui/AppSelect.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { isNative } from '../../../native/platform'
import FormAlert from '../../auth/FormAlert.vue'
import { fieldErrors, type FieldErrors } from '../../auth/formErrors'
import { useStillHere } from '../applications/useStillHere'
import { COMUNA_OPTIONS } from '../comunas'
import { trackSave } from './runningSaves'
import { saveFailure } from './saveFailure'
import { showSaveError } from './showSaveError'
import { useUnsavedChanges } from './useUnsavedChanges'

const props = defineProps<{ profile: CandidateProfile | null }>()
const emit = defineEmits<{ saved: [profile: CandidateProfile]; cancel: [] }>()

// The placeholder of the select cannot be chosen again, and these fields are optional.
const UNSPECIFIED = { value: '', label: 'Sin especificar' }
const COMUNA_CHOICES = [UNSPECIFIED, ...COMUNA_OPTIONS]
const AREA_OPTIONS = [
  UNSPECIFIED,
  ...JOB_CATEGORIES.map((category) => ({ value: category, label: category })),
]

const UNSURE = 'No sabemos si se guardó tu perfil.'

const toast = useToast()
const isStillHere = useStillHere()

// D-025: a category that was renamed or removed can still be saved in a profile.
const savedArea = props.profile?.areaOfInterest ?? ''
const isAreaListed = AREA_OPTIONS.some(({ value }) => value === savedArea)

const form = reactive({
  firstName: props.profile?.firstName ?? '',
  lastName: props.profile?.lastName ?? '',
  phone: props.profile?.phone ?? '',
  city: props.profile?.city ?? '',
  region: props.profile?.region ?? '',
  country: props.profile?.country ?? '',
  comunaCode: props.profile?.comunaCode ?? '',
  profession: props.profile?.profession ?? '',
  areaOfInterest: isAreaListed ? savedArea : '',
  skills: props.profile?.skills.join(', ') ?? '',
  bio: props.profile?.bio ?? '',
})
const errors = ref<FieldErrors>({})
const apiError = ref<string | null>(null)
// The fields do not change while it saves: that part would be lost without a word. Read-only and not
// disabled, which drops the focus. A select only has disabled, and it never sends the form.
const submitting = ref(false)
const canDiscard = useUnsavedChanges(form, submitting)

const root = useTemplateRef<HTMLFormElement>('root')

function focus(selector: string) {
  root.value?.querySelector<HTMLElement>(selector)?.focus()
}

onMounted(() => {
  // The button that opened the form is gone, so keyboard users would lose their place.
  if (props.profile) focus('input')
})

// The back button of Android arrives as Escape (native/start.ts). In the browser the form ignores it.
function onBack(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  // Without a profile there is nothing behind the form: it leaves the page, which already asks.
  if (!props.profile && !submitting.value) return
  event.preventDefault()
  if (!submitting.value && canDiscard()) emit('cancel')
}

if (isNative()) {
  document.addEventListener('keydown', onBack)
  onBeforeUnmount(() => document.removeEventListener('keydown', onBack))
}

async function submit() {
  if (submitting.value) return
  apiError.value = null
  const parsed = CandidateProfileInputSchema.safeParse({
    ...form,
    skills: form.skills.split(',').filter((skill) => skill.trim()),
  })
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error)
    await nextTick()
    focus('[aria-invalid="true"]')
    return
  }
  errors.value = {}

  const session = currentSession()
  submitting.value = true
  try {
    const saved = await trackSave(saveOwnProfile(parsed.data))
    // Whoever signed in meanwhile did not save anything.
    if (session === currentSession()) toast.show('Guardamos tu perfil.', 'success')
    emit('saved', saved)
  } catch (error) {
    if (await isStillHere()) {
      apiError.value = saveFailure(error, UNSURE)
      void showSaveError(root.value)
    } else if (session === currentSession()) {
      toast.show(saveFailure(error, UNSURE, 'No guardamos tu perfil.'), 'error')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form ref="root" class="flex flex-col gap-3.5" novalidate @submit.prevent="submit">
    <div class="flex max-w-prose flex-col gap-1.5 px-2 lg:px-0">
      <p v-if="!profile">
        Cuéntales a las empresas quién eres. Al guardar podrás agregar tu experiencia y tu
        formación.
      </p>
      <p class="text-sm text-ink-muted">
        Los campos con * son obligatorios. Para postular también necesitas teléfono, ciudad, país y
        profesión.
      </p>
    </div>

    <SplitCard tone="fields">
      <div
        class="grid gap-x-1 *:first:rounded-t-block @min-[20rem]:grid-cols-2 @min-[20rem]:*:first:rounded-tr-none @min-[20rem]:*:last:rounded-tr-block"
      >
        <AppInput
          v-model="form.firstName"
          label="Nombre *"
          autocomplete="given-name"
          maxlength="80"
          required
          :readonly="submitting"
          :error="errors.firstName"
        />
        <AppInput
          v-model="form.lastName"
          label="Apellido *"
          autocomplete="family-name"
          maxlength="80"
          required
          :readonly="submitting"
          :error="errors.lastName"
        />
      </div>
      <AppInput
        v-model="form.phone"
        label="Teléfono"
        type="tel"
        autocomplete="tel"
        hint="Solo lo ven las empresas con las que haces Match."
        :readonly="submitting"
        :error="errors.phone"
      />
      <div
        class="grid gap-x-1 @min-[20rem]:grid-cols-2 @min-[20rem]:*:last:col-span-2 @min-[32rem]:grid-cols-3 @min-[32rem]:*:last:col-span-1"
      >
        <AppInput
          v-model="form.city"
          label="Ciudad"
          maxlength="100"
          :readonly="submitting"
          :error="errors.city"
        />
        <AppInput
          v-model="form.region"
          label="Región"
          maxlength="100"
          :readonly="submitting"
          :error="errors.region"
        />
        <AppInput
          v-model="form.country"
          label="País"
          autocomplete="country-name"
          maxlength="100"
          :readonly="submitting"
          :error="errors.country"
        />
      </div>
      <AppSelect
        v-model="form.comunaCode"
        label="Comuna"
        :options="COMUNA_CHOICES"
        hint="Para filtrar ofertas por distancia. Las empresas no la ven."
        :disabled="submitting"
        :error="errors.comunaCode"
      />
      <AppInput
        v-model="form.profession"
        label="Profesión"
        maxlength="120"
        :readonly="submitting"
        :error="errors.profession"
      />
      <AppSelect
        v-model="form.areaOfInterest"
        label="Área de interés"
        :options="AREA_OPTIONS"
        :hint="
          isAreaListed
            ? undefined
            : `Tenías «${savedArea}», que ya no está en la lista. Elige otra.`
        "
        :disabled="submitting"
        :error="errors.areaOfInterest"
      />
      <AppInput
        v-model="form.skills"
        label="Habilidades"
        :hint="`Separadas por comas, hasta ${MAX_SKILLS}.`"
        :readonly="submitting"
        :error="errors.skills"
      />
      <AppTextarea
        v-model="form.bio"
        label="Sobre ti"
        hint="Qué sabes hacer y qué buscas."
        maxlength="2000"
        :rows="5"
        :readonly="submitting"
        :error="errors.bio"
      />
      <!-- Next to the button and not on top, which on a phone is off screen when saving. The margin
           keeps it clear of the menu. -->
      <FormAlert
        v-if="apiError"
        :message="apiError"
        class="mt-1 scroll-mb-[calc(var(--spacing-menu)+1rem)]"
      />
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
  </form>
</template>
