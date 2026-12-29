<script setup lang="ts" generic="T">
import type { ZodType } from 'zod'
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { currentSession } from '../../../api/client'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useUpload } from '../../../composables/useUpload'
import { shrinkPhoto } from '../../../native/shrinkPhoto'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'

const props = defineProps<{
  label: string
  // Adds a second way to choose the file: a photo taken now.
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
  failure: string
}>()
const emit = defineEmits<{ uploaded: [answer: T] }>()

const toast = useToast()
const { progress, uploading, upload } = useUpload()
const error = ref<string | null>(null)

const id = useId()
const errorId = `${id}-error`
const hintId = `${id}-hint`
const describedBy = computed(() => (error.value ? `${errorId} ${hintId}` : hintId))

let hasLeft = false
onBeforeUnmount(() => {
  hasLeft = true
})

function check(file: File): string | null {
  // Some systems do not know the type of a file and leave it empty: the API looks inside it.
  if (file.type && !props.types.includes(file.type)) return props.typeError
  if (file.size > props.maxMegabytes * 1024 * 1024) return props.sizeError
  return null
}

// Not `disabled` while it uploads, which would take the focus away from the keyboard.
function onClick(event: MouseEvent) {
  if (uploading.value) event.preventDefault()
}

async function onChange(event: Event, prepare?: (file: File) => Promise<File>) {
  const input = event.target as HTMLInputElement
  const chosen = input.files?.[0]
  // Otherwise choosing the same file again, after an error, would not fire `change`.
  input.value = ''
  if (!chosen || uploading.value) return

  const session = currentSession()
  const file = prepare ? await prepare(chosen) : chosen
  // Meanwhile the person can leave, sign out or choose another file.
  if (prepare && (hasLeft || uploading.value || session !== currentSession())) return
  error.value = check(file)
  if (error.value) return
  try {
    const answer = await upload(props.path, file, { schema: props.schema })
    // Whoever signed in meanwhile did not upload anything.
    if (session === currentSession()) toast.show(props.success, 'success')
    emit('uploaded', answer)
  } catch (caught) {
    const message = apiErrorMessage(caught)
    if (!hasLeft) error.value = message
    // Nobody sees this card anymore.
    else if (session === currentSession()) toast.show(`${props.failure} ${message}`, 'error')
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
            @change="onChange($event, shrinkPhoto)"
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
