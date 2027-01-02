<script setup lang="ts">
import type { ImageShape } from '@swipzen/shared/common'
import { EmployerProfileSchema, type EmployerProfile } from '@swipzen/shared/employer'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
} from 'vue'
import { currentSession, fileUrl } from '../../../api/client'
import { removeCompanyImage } from '../../../api/employer/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ChoiceGroup from '../../../components/ui/ChoiceGroup.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useUpload } from '../../../composables/useUpload'
import FormAlert from '../../auth/FormAlert.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import { useStillHere } from '../../candidate/applications/useStillHere'
import { useUnsavedChanges } from '../../candidate/profile/useUnsavedChanges'
import { isNoAnswer } from '../jobs/jobErrors'
import { cropPhoto, freeAxis, openPhoto, shapeFor } from './imageCrop'
import ImagePicker from './ImagePicker.vue'
import PhotoSlider from './PhotoSlider.vue'
import { useCloseOnBack } from './useCloseOnBack'

const props = defineProps<{ profile: EmployerProfile; newPhoto: File | null }>()
const emit = defineEmits<{ updated: [profile: EmployerProfile]; cancel: [] }>()

const SHAPES: { value: ImageShape; label: string }[] = [
  { value: 'WIDE', label: 'Horizontal' },
  { value: 'SQUARE', label: 'Cuadrada' },
]

const toast = useToast()
const { upload, progress } = useUpload()
const isStillHere = useStillHere()

const pickedName = ref('')
const opening = ref(false)
const photo = shallowRef<{ name: string; bitmap: ImageBitmap; url: string } | null>(null)
const shape = ref<ImageShape>(props.profile.imageShape ?? 'WIDE')
// One for each shape, so that going back to the other finds it as it was.
const positions = ref({ WIDE: 0.5, SQUARE: 0.5 })
const sending = ref<'save' | 'remove' | null>(null)
const error = ref<string | null>(null)

const root = useTemplateRef<HTMLElement>('root')

// What there is to lose here is a photo that was chosen and not saved.
const isSending = computed(() => sending.value !== null)
const canDiscard = useUnsavedChanges(
  {
    get hasNewPhoto() {
      return photo.value !== null
    },
  },
  isSending,
)
useCloseOnBack({
  submitting: isSending,
  canDiscard,
  close: () => emit('cancel'),
  hasSheet: true,
})

const isSquare = computed(() => shape.value === 'SQUARE')
const axis = computed(() => photo.value && freeAxis(photo.value.bitmap, shape.value))
const imageUrl = computed(() => {
  if (photo.value) return photo.value.url
  return props.profile.imageFileId ? fileUrl(props.profile.imageFileId) : undefined
})
const imageName = computed(() => {
  if (photo.value) return photo.value.name
  return props.profile.imageFileId ? 'Tu imagen actual' : pickedName.value
})
const hasPreview = computed(() => opening.value || imageUrl.value !== undefined)
const hint = computed(() => {
  if (!hasPreview.value) return undefined
  return axis.value ? 'Arrástrala, o toca lo que quieras al centro.' : 'Así se verá en tus ofertas.'
})
const frame = computed(() =>
  isSquare.value
    ? 'aspect-square w-[min(50%-2px,11.875rem)] rounded-tl-block @max-2xs:w-full @max-2xs:rounded-t-block'
    : 'aspect-3/1 w-full rounded-t-block',
)
// In quarters, or a screen reader would not stop talking.
const spokenProgress = computed(() =>
  sending.value === 'save' ? `Subiendo tu imagen, ${Math.floor(progress.value / 25) * 25} %.` : '',
)

let lastPick = 0

function releasePhoto() {
  photo.value?.bitmap.close()
  if (photo.value) URL.revokeObjectURL(photo.value.url)
}

async function pick(file: File) {
  const turn = ++lastPick
  pickedName.value = file.name
  opening.value = true
  error.value = null
  try {
    const bitmap = await openPhoto(file)
    // Another photo was chosen meanwhile, or this screen closed.
    if (turn !== lastPick) {
      bitmap.close()
      return
    }
    releasePhoto()
    photo.value = { name: file.name, bitmap, url: URL.createObjectURL(file) }
    shape.value = shapeFor(bitmap)
    positions.value = { WIDE: 0.5, SQUARE: 0.5 }
  } catch {
    if (turn !== lastPick) return
    error.value = 'No pudimos abrir esa foto. Prueba con otra, en JPG, PNG o WebP.'
  }
  opening.value = false
}

async function send(kind: 'save' | 'remove', request: () => Promise<EmployerProfile>) {
  const trigger = document.activeElement
  sending.value = kind
  error.value = null
  // Whoever signs in meanwhile must not get the notices.
  const session = currentSession()
  try {
    const updated = await request()
    if (session !== currentSession()) return
    toast.show(kind === 'save' ? 'Guardamos tu imagen.' : 'Quitaste la imagen.', 'success')
    emit('updated', updated)
  } catch (caught) {
    const reason = apiErrorMessage(caught)
    if (!(await isStillHere())) {
      if (session !== currentSession()) return
      const unanswered =
        kind === 'save' ? 'No sabemos si se guardó tu imagen.' : 'No sabemos si se quitó la imagen.'
      const failed =
        kind === 'save' ? 'No pudimos guardar tu imagen.' : 'No pudimos quitar la imagen.'
      toast.show(`${isNoAnswer(caught) ? unanswered : failed} ${reason}`, 'error')
      return
    }
    error.value = reason
    sending.value = null
    await nextTick()
    // The button was disabled meanwhile, and that leaves the keyboard without a place.
    if (document.activeElement === document.body && trigger instanceof HTMLElement) trigger.focus()
  }
}

function save() {
  const bitmap = photo.value?.bitmap
  if (!bitmap) return
  const chosen = shape.value
  void send('save', async () => {
    const crop = await cropPhoto(bitmap, chosen, positions.value[chosen])
    return upload(`/employers/me/image?shape=${chosen}`, crop, { schema: EmployerProfileSchema })
  })
}

if (props.newPhoto) void pick(props.newPhoto)

onMounted(() => {
  // The link that opened this screen is gone, so keyboard users would lose their place.
  root.value?.querySelector('h1')?.focus()
})

onBeforeUnmount(() => {
  lastPick++
  releasePhoto()
})
</script>

<template>
  <div ref="root">
    <PageHeader title="Tu imagen" :description="hint">
      <button
        type="button"
        class="link-quiet disabled:opacity-60"
        :disabled="sending !== null"
        @click="emit('cancel')"
      >
        Cancelar
      </button>
    </PageHeader>

    <div
      class="flex flex-col gap-3.5 lg:grid lg:grid-cols-[28.5rem_minmax(0,28.5rem)] lg:items-start lg:gap-20"
    >
      <div v-if="hasPreview" class="@container flex flex-col gap-1">
        <!-- Of the same height in both shapes, so that what is below does not move. -->
        <div class="flex min-h-100 flex-col gap-1 @max-2xs:min-h-0">
          <div class="flex gap-1 @max-2xs:flex-col">
            <div
              v-if="opening"
              class="flex items-center justify-center bg-lilac-100"
              :class="frame"
            >
              <AppSpinner label="Abriendo la foto" />
            </div>
            <PhotoSlider
              v-else-if="photo && axis"
              v-model="positions[shape]"
              :src="photo.url"
              :photo="photo.bitmap"
              :shape="shape"
              :axis="axis"
              :disabled="sending !== null"
              :class="frame"
            />
            <img
              v-else
              :src="imageUrl"
              :alt="`Imagen de ${profile.companyName}`"
              class="object-cover"
              :class="[frame, photo ? 'bg-white' : 'bg-lilac-100']"
            />
            <div
              v-if="isSquare"
              class="flex min-w-0 flex-1 flex-col justify-between gap-2 rounded-tr-block bg-lilac px-5 pt-5.5 pb-5 @max-2xs:rounded-none"
            >
              <!-- Only the lines that leave the image square, to frame it as it will be seen. -->
              <p
                class="line-clamp-3 font-semibold @max-[20rem]:line-clamp-2 @max-2xs:line-clamp-none"
              >
                {{ profile.companyName }}
              </p>
              <p>Modalidad y lugar</p>
            </div>
          </div>
          <div class="grow bg-lilac px-6 py-5" :class="{ 'rounded-b-block': !photo }">
            <p v-if="!isSquare" class="mb-3 font-semibold">{{ profile.companyName }}</p>
            <p
              class="font-display text-[length:min(2.625rem,(100cqw-3rem)/3.6)]/[0.98] font-bold tracking-[-0.026em] text-balance [word-spacing:0.05em]"
            >
              El cargo de tu oferta
            </p>
            <p class="mt-4 font-display text-lg font-semibold [word-spacing:0.05em]">Sueldo</p>
            <div class="mt-1.5">
              <p v-if="!isSquare">Modalidad y lugar</p>
              <p>Tipo de contrato</p>
            </div>
          </div>
        </div>
        <ChoiceGroup
          v-if="photo"
          v-model="shape"
          legend="Forma"
          hide-legend
          :options="SHAPES"
          :disabled="opening || sending !== null"
          class="[&_label:first-of-type]:rounded-bl-block [&_label:last-of-type]:rounded-br-block @max-[13rem]:[&_label:first-of-type]:rounded-none @max-[13rem]:[&_label:last-of-type]:rounded-b-block"
        />
      </div>

      <SplitCard tone="fields">
        <!-- Without clipping, or the round corner would cut the outline of the link. -->
        <div
          class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 overflow-visible! bg-lilac-50 pt-4.5 pr-4.5 pb-2.5 pl-6"
        >
          <div class="min-w-0 flex-1 basis-32">
            <p class="line-clamp-2 font-semibold wrap-anywhere">{{ imageName }}</p>
            <p class="mt-0.5 text-xs text-ink-muted">JPG, PNG o WebP</p>
          </div>
          <ImagePicker :busy="sending !== null" @pick="pick">Cambiar</ImagePicker>
        </div>
        <FormAlert v-if="error" :message="error" class="mt-1" />
        <template v-if="photo || profile.imageFileId" #actions>
          <AppButton
            v-if="photo"
            class="tabular-nums"
            :loading="sending === 'save'"
            :disabled="opening || sending !== null"
            @click="save"
          >
            {{ sending === 'save' ? `Subiendo, ${progress} %` : 'Guardar' }}
          </AppButton>
          <!-- Never beside a new photo: it deletes the saved image, which is not on screen then. -->
          <AppButton
            v-else
            variant="secondary"
            :loading="sending === 'remove'"
            :disabled="opening || sending !== null"
            @click="send('remove', removeCompanyImage)"
          >
            Quitar
          </AppButton>
        </template>
      </SplitCard>
    </div>
    <p aria-live="polite" class="sr-only">{{ spokenProgress }}</p>
  </div>
</template>
