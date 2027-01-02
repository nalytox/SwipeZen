<script setup lang="ts">
import { ResumeSchema, type Resume } from '@swipzen/shared/candidate'
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { getResumes } from '../../../api/candidate/profile'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import { apiErrorMessage } from '../../auth/formErrors'
import ResumeFile from './ResumeFile.vue'
import UploadCard from './UploadCard.vue'

// null until the API answers: the page must not say that the CV is missing without knowing it.
const resumes = defineModel<Resume[] | null>({ required: true })

const root = useTemplateRef<HTMLElement>('root')
const loadError = ref<string | null>(null)

const current = computed(() => resumes.value?.find((resume) => resume.isCurrent))
const previous = computed(() => resumes.value?.filter((resume) => !resume.isCurrent) ?? [])

// Here and not in each file: a new version moves the current one to the other list, which mounts it
// again, and that must not cancel its download.
const downloads = new AbortController()
onBeforeUnmount(() => downloads.abort())

async function load() {
  loadError.value = null
  try {
    resumes.value = await getResumes()
  } catch (error) {
    loadError.value = apiErrorMessage(error)
  }
}

// The button is about to go, and the title of the page is far away on a phone.
function retry() {
  root.value?.focus()
  void load()
}

function onUploaded(uploaded: Resume) {
  const older = resumes.value ?? []
  resumes.value = [uploaded, ...older.map((resume) => ({ ...resume, isCurrent: false }))]
}

// The card already says that it is not known: if this fails too, there is nothing to add.
async function refresh() {
  const before = resumes.value
  const latest = await getResumes().catch(() => before)
  // Another version may have been uploaded meanwhile.
  if (resumes.value === before) resumes.value = latest
}

void load()
</script>

<template>
  <div ref="root" tabindex="-1" class="flex flex-col">
    <ErrorState
      v-if="loadError"
      title="No pudimos cargar tu CV"
      :description="loadError"
      @retry="retry"
    />
    <AppSpinner v-else-if="!resumes" size="lg" label="Cargando tu CV" class="self-center py-6" />
    <UploadCard
      v-else
      :label="current ? 'Subir otra versión' : 'Subir CV'"
      path="/candidates/me/resume"
      :schema="ResumeSchema"
      :types="['application/pdf']"
      :max-megabytes="5"
      hint="PDF de hasta 5 MB."
      type-error="El CV tiene que ser un PDF."
      size-error="El CV puede pesar hasta 5 MB."
      progress-label="Subiendo tu CV"
      success="Guardamos tu CV."
      unsure="No sabemos si se guardó tu CV."
      refused="No pudimos subir tu CV."
      @uploaded="onUploaded"
      @answer-lost="refresh"
    >
      <h2 class="text-lg font-semibold">CV</h2>
      <div v-if="current" class="mt-4.5">
        <ResumeFile :key="current.id" :resume="current" :signal="downloads.signal" />
      </div>
      <p v-else class="mt-1.5">Aún no subes tu CV.</p>
      <p class="mt-3.5">Cada postulación conserva la versión del CV con que la enviaste.</p>
      <template v-if="previous.length > 0">
        <h3 id="previous-resumes" class="mt-5 font-semibold">Versiones anteriores</h3>
        <ul aria-labelledby="previous-resumes" class="divide-y divide-lilac-100">
          <li v-for="resume in previous" :key="resume.id" class="py-3.5 last:pb-0">
            <ResumeFile :resume="resume" :signal="downloads.signal" />
          </li>
        </ul>
      </template>
    </UploadCard>
  </div>
</template>
