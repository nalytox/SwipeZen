<script setup lang="ts">
import type { Resume } from '@swipzen/shared/candidate'
import { computed, ref } from 'vue'
import { fetchFile } from '../../../api/candidate/files'
import { useToast } from '../../../composables/useToast'
import { isNative } from '../../../native/platform'
import { apiErrorMessage } from '../../auth/formErrors'
import { formatDate } from '../format'

const props = defineProps<{ resume: Resume; signal: AbortSignal }>()

const toast = useToast()
const downloading = ref(false)

const uploadedOn = computed(() => {
  const date = formatDate(props.resume.createdAt)
  return props.resume.isCurrent ? `Vigente, la subiste el ${date}` : `La subiste el ${date}`
})

async function download() {
  if (downloading.value) return
  downloading.value = true
  try {
    const blob = await fetchFile(props.resume.fileId, props.signal)
    if (!props.signal.aborted) await save(blob, props.resume.originalName)
  } catch (error) {
    if (props.signal.aborted) return
    toast.show(`No pudimos descargar tu CV. ${apiErrorMessage(error)}`, 'error')
  } finally {
    downloading.value = false
  }
}

async function save(blob: Blob, name: string) {
  if (isNative()) {
    const { shareFile } = await import('../../../native/shareFile')
    return shareFile(blob, name)
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  // Safari reads the file after the click: freeing it right away would cancel the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
</script>

<template>
  <!-- Less padding below than other links, or the outline would cross the date. -->
  <button
    type="button"
    class="link text-left wrap-anywhere -mb-1 pb-1"
    :aria-label="`Descargar ${resume.originalName}`"
    :aria-describedby="`resume-${resume.id}`"
    @click="download"
  >
    {{ resume.originalName }}
  </button>
  <p :id="`resume-${resume.id}`" class="mt-2.5 text-sm text-ink-muted" aria-live="polite">
    {{ downloading ? 'Descargando…' : uploadedOn }}
  </p>
</template>
