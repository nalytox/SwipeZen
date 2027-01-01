<script setup lang="ts">
import { CandidateProfileSchema } from '@swipzen/shared/candidate'
import { ref, watch } from 'vue'
import { fetchFile } from '../../../api/candidate/files'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import { isNative } from '../../../native/platform'
import UploadCard from './UploadCard.vue'

const fileId = defineModel<string | null>({ required: true })

const photoUrl = ref<string | null>(null)
const failed = ref(false)

watch(
  fileId,
  async (id, _previous, onCleanup) => {
    const controller = new AbortController()
    let url: string | null = null
    // Runs when the photo changes and when leaving the page.
    onCleanup(() => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    })

    photoUrl.value = null
    failed.value = false
    if (!id) return
    try {
      const blob = await fetchFile(id, controller.signal)
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      photoUrl.value = url
    } catch {
      if (!controller.signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)

function onImageError() {
  photoUrl.value = null
  failed.value = true
}
</script>

<template>
  <UploadCard
    :label="fileId ? 'Cambiar foto' : 'Subir foto'"
    :camera-label="isNative() ? 'Tomar foto' : undefined"
    path="/candidates/me/photo"
    :schema="CandidateProfileSchema"
    :types="['image/jpeg', 'image/png', 'image/webp']"
    :max-megabytes="3"
    hint="JPG, PNG o WebP de hasta 3 MB."
    type-error="La foto tiene que ser JPG, PNG o WebP."
    size-error="La foto puede pesar hasta 3 MB."
    progress-label="Subiendo tu foto"
    success="Guardamos tu foto."
    failure="No pudimos subir tu foto."
    @uploaded="fileId = $event.photoFileId"
  >
    <h2 class="text-lg font-semibold">Foto</h2>
    <img
      v-if="photoUrl"
      :src="photoUrl"
      alt="Tu foto de perfil"
      class="mt-3.5 aspect-square w-32 max-w-full rounded-block object-cover"
      @error="onImageError"
    />
    <p v-else-if="failed" class="mt-1.5">No pudimos cargar tu foto.</p>
    <div
      v-else-if="fileId"
      class="mt-3.5 flex aspect-square w-32 max-w-full items-center justify-center rounded-block bg-lilac-100"
    >
      <AppSpinner label="Cargando tu foto" />
    </div>
    <p v-else class="mt-1.5">Aún no subes tu foto.</p>
  </UploadCard>
</template>
