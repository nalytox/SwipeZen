<script setup lang="ts" generic="T">
import type { ZodType } from 'zod'
import { computed, onBeforeUnmount, ref, useId, useTemplateRef } from 'vue'
import { currentSession } from '../../../api/client'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useUpload } from '../../../composables/useUpload'
import { shrinkPhoto } from '../../../native/shrinkPhoto'
import FormAlert from '../../auth/FormAlert.vue'
import { mayHaveArrived, saveFailure } from './saveFailure'

const props = defineProps<{
  label: string
  // Only for photos in the app: adds the camera, and shrinks what is too big for the API.
  cameraLabel?: string
  path: string
  schema: ZodType<T>
  types: string[]
  maxMegabytes: number
  hint: string
  typeError: string
  sizeError: string
  progressLabel: string
  success: string
  unsure: string
  refused: string
}>()
const emit = defineEmits<{ uploaded: [answer: T]; answerLost: [] }>()

const toast = useToast()
const { progress, uploading, upload } = useUpload()
const error = ref<string | null>(null)

const picker = useTemplateRef<HTMLInputElement>('picker')
const id = useId()
const errorId = `${id}-error`
const hintId = `${id}-hint`
const describedBy = computed(() => (error.value ? `${errorId} ${hintId}` : hintId))

let hasLeft = false
onBeforeUnmount(() => {
  hasLeft = true
})

function isTooBig(file: File): boolean {
  return file.size > props.maxMegabytes * 1024 * 1024
}

function check(file: File): string | null {
  // Some systems do not know the type of a file and leave it empty: the API looks inside it.
  if (file.type && !props.types.includes(file.type)) return props.typeError
  if (isTooBig(file)) return props.sizeError
  return null
}

// Not `disabled` while it uploads, which would take the focus away from the keyboard.
function onClick(event: MouseEvent) {
  if (uploading.value) event.preventDefault()
}

async function onChange(event: Event, isFromCamera = false) {
  const input = event.target as HTMLInputElement
  const chosen = input.files?.[0]
  // Otherwise choosing the same file again, after an error, would not fire `change`.
  input.value = ''
  if (!chosen || uploading.value) return

  const session = currentSession()
  const mustShrink = isFromCamera || (props.cameraLabel !== undefined && isTooBig(chosen))
  const file = mustShrink ? await shrinkPhoto(chosen) : chosen
  // Meanwhile the person can leave, sign out or choose another file.
  if (mustShrink && (hasLeft || uploading.value || session !== currentSession())) return
  error.value = check(file)
  if (error.value) return
  // The camera goes away while it uploads, and it would take the focus with it.
  if (isFromCamera && document.activeElement === input) picker.value?.focus()
  try {
    const answer = await upload(props.path, file, { schema: props.schema })
    // Whoever signed in meanwhile did not upload anything.
    if (session === currentSession()) toast.show(props.success, 'success')
    emit('uploaded', answer)
  } catch (caught) {
    if (!hasLeft) error.value = saveFailure(caught, props.unsure)
    // Nobody sees this card anymore.
    else if (session === currentSession()) {
      toast.show(saveFailure(caught, props.unsure, props.refused), 'error')
    }
    if (mayHaveArrived(caught)) emit('answerLost')
  }
}
</script>

<template>
  <SplitCard as="section" tone="fields">
    <div class="bg-lilac-50 p-6">
      <slot />
      <p :id="hintId" class="mt-3.5 mb-3 text-sm text-ink-muted">{{ hint }}</p>
      <label
        class="link tabular-nums has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink has-aria-disabled:pointer-events-none"
      >
        {{ uploading ? `Subiendo, ${progress} %` : label }}
        <input
          ref="picker"
          type="file"
          class="sr-only"
          :accept="types.join()"
          :aria-disabled="uploading || undefined"
          :aria-invalid="error ? true : undefined"
          :aria-describedby="describedBy"
          @click="onClick"
          @change="onChange($event)"
        />
      </label>
      <div v-if="cameraLabel && !uploading" class="mt-5.5">
        <label
          class="link has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
        >
          {{ cameraLabel }}
          <!-- Not the types of the card: only `image/*` opens the camera in the WebView. -->
          <input
            type="file"
            class="sr-only"
            accept="image/*"
            capture="user"
            :aria-describedby="describedBy"
            @change="onChange($event, true)"
          />
        </label>
      </div>
      <div
        v-if="uploading"
        role="progressbar"
        :aria-label="progressLabel"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progress"
        class="mt-3 h-1.5 bg-lilac"
      >
        <div class="h-full bg-ink" :style="{ width: `${progress}%` }" />
      </div>
    </div>
    <FormAlert v-if="error" :id="errorId" :message="error" class="mt-1" />
  </SplitCard>
</template>
