<script setup lang="ts">
import { EmployerProfileSchema, type EmployerProfile } from '@swipzen/shared/employer'
import { computed } from 'vue'
import { fileUrl } from '../../../api/client'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useUpload } from '../../../composables/useUpload'
import FormAlert from '../../auth/FormAlert.vue'
import { formatPlace } from '../format'

const props = defineProps<{ profile: EmployerProfile }>()
const emit = defineEmits<{ logoUpdated: [profile: EmployerProfile]; logoFailed: [] }>()

const toast = useToast()
const { upload, uploading, progress, error } = useUpload()

const isSquare = computed(() => props.profile.imageShape === 'SQUARE')
const place = computed(
  () => formatPlace(props.profile.city, props.profile.country) || 'Ciudad y país sin completar',
)
const logoLabel = computed(() => {
  if (uploading.value) return `Subiendo, ${progress.value} %`
  return props.profile.logoFileId ? 'Cambiar logo' : 'Subir logo'
})

async function onFileChange(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  const file = event.target.files?.[0]
  // Otherwise choosing the same file again after an error would not fire a change.
  event.target.value = ''
  if (!file) return

  try {
    const updated = await upload('/employers/me/logo', file, { schema: EmployerProfileSchema })
    toast.show('Actualizaste el logo.', 'success')
    emit('logoUpdated', updated)
  } catch {
    // useUpload already left the reason in `error`.
    emit('logoFailed')
  }
}

// Not `disabled`, which would send the keyboard focus back to the start of the page.
function blockWhileUploading(event: MouseEvent) {
  if (uploading.value) event.preventDefault()
}
</script>

<template>
  <SplitCard tone="fields">
    <!-- One above the other with a very large text, which does not fit beside the square. -->
    <div v-if="profile.imageFileId" class="mb-1 flex gap-1 @max-2xs:flex-col">
      <img
        :src="fileUrl(profile.imageFileId)"
        :alt="`Imagen de ${profile.companyName}`"
        class="bg-lilac-100 object-cover"
        :class="
          isSquare
            ? 'aspect-square w-[min(50%-2px,11.875rem)] @max-2xs:w-full'
            : 'aspect-3/1 w-full'
        "
      />
      <div v-if="isSquare" class="min-w-0 flex-1 bg-lilac pt-5.5 pr-4 pb-5 pl-5">
        <p>{{ place }}</p>
      </div>
    </div>
    <div class="bg-lilac px-6" :class="isSquare ? 'pt-5' : profile.imageFileId ? 'pt-5.5' : 'pt-6'">
      <h2 class="text-3xl text-[length:min(var(--text-3xl),(100cqw-3rem)/6.2)] font-bold">
        {{ profile.companyName }}
      </h2>
      <p v-if="!isSquare" class="mt-2.5">{{ place }}</p>
      <!-- Reversed: a link that does not fit beside the logo goes above it, never on the cut. -->
      <div
        class="flex flex-wrap-reverse items-start justify-between gap-x-4 gap-y-5.5"
        :class="isSquare ? 'mt-4' : 'mt-2.5'"
      >
        <div class="relative -mb-px aspect-2/1 w-[min(9.5rem,44.4cqw)] rounded-t-full bg-white">
          <img
            v-if="profile.logoFileId"
            :src="fileUrl(profile.logoFileId)"
            :alt="`Logo de ${profile.companyName}`"
            class="absolute inset-x-[21%] bottom-[13%] h-[63%] w-[58%] object-contain"
          />
        </div>
        <label
          class="link mb-3 tabular-nums has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink has-aria-disabled:pointer-events-none"
        >
          {{ logoLabel }}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="sr-only"
            :aria-disabled="uploading"
            @click="blockWhileUploading"
            @change="onFileChange"
          />
        </label>
      </div>
      <p aria-live="polite" class="sr-only">{{ uploading ? 'Subiendo el logo.' : '' }}</p>
    </div>
    <FormAlert v-if="error" :message="error" class="mt-1" />
    <template #actions><slot name="actions" /></template>
  </SplitCard>
</template>
