<script setup lang="ts">
import { EmployerProfileSchema, type EmployerProfile } from '@swipzen/shared/employer'
import { computed } from 'vue'
import { currentSession, fileUrl } from '../../../api/client'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useUpload } from '../../../composables/useUpload'
import FormAlert from '../../auth/FormAlert.vue'
import { useStillHere } from '../../candidate/applications/useStillHere'
import { fitTitle } from '../../candidate/fitTitle'
import { formatPlace } from '../format'
import { isNoAnswer } from '../jobs/jobErrors'
import ImagePicker from './ImagePicker.vue'

const props = defineProps<{ profile: EmployerProfile }>()
const emit = defineEmits<{
  logoUpdated: [profile: EmployerProfile]
  logoFailed: []
  // With the photo that was chosen, when there was no image yet.
  editImage: [file: File | null]
}>()

const toast = useToast()
const isStillHere = useStillHere()
const { upload, uploading, progress, error } = useUpload()

const isSquare = computed(() => props.profile.imageShape === 'SQUARE')
const place = computed(
  () => formatPlace(props.profile.city, props.profile.country) || 'Ciudad y país sin completar',
)
// The focus comes back to it, and the margin brings the image into view.
const imageLink = {
  type: 'button',
  class: 'link scroll-mt-[50dvh] text-left',
  'data-image-link': '',
} as const
const logoLabel = computed(() => {
  if (uploading.value) return `Subiendo, ${progress.value} %`
  return props.profile.logoFileId ? 'Cambiar logo' : 'Subir logo'
})

async function uploadLogo(file: File) {
  const session = currentSession()
  try {
    const updated = await upload('/employers/me/logo', file, { schema: EmployerProfileSchema })
    // Whoever signed in meanwhile did not upload anything.
    if (session !== currentSession()) return
    toast.show('Actualizaste el logo.', 'success')
    emit('logoUpdated', updated)
  } catch (caught) {
    // useUpload already left the reason in `error`.
    if (await isStillHere()) {
      emit('logoFailed')
    } else if (session === currentSession()) {
      const failure = isNoAnswer(caught)
        ? 'No sabemos si se guardó el logo.'
        : 'No pudimos actualizar el logo.'
      toast.show(`${failure} ${error.value ?? ''}`.trim(), 'error')
    }
  }
}
</script>

<template>
  <SplitCard tone="fields">
    <!-- One above the other with a very large text, which does not fit beside the square. -->
    <div v-if="profile.imageFileId" class="mb-1 flex gap-1 @max-2xs:flex-col">
      <!-- The cell stretches with the one beside it, and a square image fills it. -->
      <div
        class="bg-lilac"
        :class="isSquare ? 'w-[min(50%-2px,11.875rem)] @max-2xs:w-full' : 'w-full'"
      >
        <img
          :src="fileUrl(profile.imageFileId)"
          :alt="`Imagen de ${profile.companyName}`"
          class="w-full bg-lilac-100 object-cover"
          :class="isSquare ? 'aspect-square h-full' : 'aspect-3/1'"
        />
      </div>
      <div
        v-if="isSquare"
        class="flex min-w-0 flex-1 flex-col items-start justify-between gap-3 bg-lilac pt-5.5 pr-2.5 pb-5 pl-5"
      >
        <p>{{ place }}</p>
        <button v-bind="imageLink" @click="emit('editImage', null)">Cambiar imagen</button>
      </div>
    </div>
    <div class="bg-lilac px-6" :class="isSquare ? 'pt-5' : profile.imageFileId ? 'pt-5.5' : 'pt-6'">
      <h2
        class="text-3xl font-bold wrap-break-word"
        :style="fitTitle(profile.companyName, 'var(--text-3xl)', '3rem')"
      >
        {{ profile.companyName }}
      </h2>
      <p v-if="!isSquare" :class="profile.imageFileId ? 'mt-2.5' : 'mt-3'">{{ place }}</p>
      <!-- Reversed: the links that do not fit beside the logo go above it, never on the cut. -->
      <div
        class="flex flex-wrap-reverse items-start justify-between gap-x-3"
        :class="isSquare ? 'mt-4' : 'mt-2.5'"
      >
        <div class="relative -mb-px aspect-2/1 max-w-38 grow basis-[40cqw] rounded-t-full bg-white">
          <img
            v-if="profile.logoFileId"
            :src="fileUrl(profile.logoFileId)"
            :alt="`Logo de ${profile.companyName}`"
            class="absolute inset-x-[21%] bottom-[13%] h-[63%] w-[58%] object-contain"
          />
        </div>
        <div class="flex flex-col items-start gap-5.5 pb-5.5">
          <ImagePicker
            v-if="!profile.imageFileId"
            data-image-link
            class="scroll-mt-[50dvh]"
            @pick="emit('editImage', $event)"
          >
            Agregar imagen
          </ImagePicker>
          <button v-else-if="!isSquare" v-bind="imageLink" @click="emit('editImage', null)">
            Cambiar imagen
          </button>
          <ImagePicker :busy="uploading" @pick="uploadLogo">{{ logoLabel }}</ImagePicker>
        </div>
      </div>
      <p aria-live="polite" class="sr-only">{{ uploading ? 'Subiendo el logo.' : '' }}</p>
    </div>
    <FormAlert v-if="error" :message="error" class="mt-1" />
    <template #actions><slot name="actions" /></template>
  </SplitCard>
</template>
