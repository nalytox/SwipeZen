<script setup lang="ts">
import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { z } from 'zod'
import { getOwnProfile } from '../../../api/candidate/profile'
import { currentSession } from '../../../api/client'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { useToast } from '../../../composables/useToast'
import { useAuthStore } from '../../../stores/auth'
import { apiErrorMessage } from '../../auth/formErrors'
import LogoutButton from '../../auth/LogoutButton.vue'
import EducationSection from './EducationSection.vue'
import ExperienceSection from './ExperienceSection.vue'
import PhotoField from './PhotoField.vue'
import ProfileForm from './ProfileForm.vue'
import { isNotFound } from './profileItems'
import { describeMissing } from './requirements'
import ResumeSection from './ResumeSection.vue'
import { forgetLostAnswer, hasLostAnswer, waitForSaves } from './runningSaves'

const STILL_SAVING = 'Tus últimos cambios aún se están guardando. Espera un momento y reintenta.'

const profile = ref<CandidateProfile | null>(null)
// Apart from the profile, so that an answer about its data that left before the upload does not bring
// the previous photo back.
const uploadedPhoto = ref<string | null>(null)
const resumes = ref<Resume[] | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
const editing = ref(false)

const route = useRoute()
const auth = useAuthStore()
const toast = useToast()
const root = useTemplateRef<HTMLElement>('root')

const isSheetShown = computed(() => !loading.value && !loadError.value && !editing.value)

const photoFileId = computed({
  get: () => uploadedPhoto.value ?? profile.value?.photoFileId ?? null,
  set: (id) => (uploadedPhoto.value = id),
})

const fullName = computed(() => `${profile.value?.firstName} ${profile.value?.lastName}`)

// As in EmptyState, only as big as the longest word fits: 6.2 em for 11 letters. A word too long even
// for that breaks before it gets too small to read.
const nameSize = computed(() => {
  const longest = Math.max(...fullName.value.split(/[\s-]+/).map((word) => word.length))
  return `max(0.75rem, min(var(--text-3xl), (100cqw - 3rem) / ${Math.max(6.2, longest * 0.6)}))`
})

const toComplete = computed(() => describeMissing(profile.value, resumes.value))

// The offer that sent here to complete what was missing.
const applyingTo = computed(() => {
  const { success, data } = z.uuid().safeParse(route.query.postular)
  return success ? data : null
})
const canContinue = computed(
  () => isSheetShown.value && applyingTo.value && resumes.value && !toComplete.value,
)

const facts = computed(() => [
  { label: 'Correo', value: auth.user?.email },
  { label: 'Teléfono', value: profile.value?.phone },
  {
    label: 'Ubicación',
    value: [profile.value?.city, profile.value?.region, profile.value?.country]
      .filter(Boolean)
      .join(', '),
  },
  { label: 'Área de interés', value: profile.value?.areaOfInterest },
])

async function load() {
  loading.value = true
  loadError.value = null
  const session = currentSession()
  try {
    // With what was there before, saving again would undo the save that is on its way.
    const isSaved = await waitForSaves()
    if (session !== currentSession()) return
    if (!isSaved) {
      loadError.value = STILL_SAVING
      return
    }
    forgetLostAnswer()
    const photoBefore = uploadedPhoto.value
    profile.value = await getOwnProfile()
    // This answer already knows that photo, unless it was uploaded while the answer was on its way.
    if (uploadedPhoto.value === photoBefore) uploadedPhoto.value = null
  } catch (error) {
    // D-022: the profile is born with its first save, so this account just has not filled it yet.
    if (isNotFound(error)) profile.value = null
    else loadError.value = apiErrorMessage(error)
  } finally {
    // If the session ended, the empty form would show up while the login page arrives.
    if (session === currentSession()) loading.value = false
  }
}

// The button is about to go, so the focus waits in the title.
async function reload() {
  root.value?.querySelector('h1')?.focus()
  await load()
}

// Closing a form or a dialog, whatever it did.
async function onClosed() {
  if (hasLostAnswer()) await replacePage()
}

async function replacePage() {
  void load()
  await nextTick()
  // Everything else on the page is about to be replaced.
  root.value?.querySelector('h1')?.focus()
}

// Saving replaces the whole profile: starting from old data would undo what another tab saved.
async function edit() {
  editing.value = true
  await reload()
  // Nobody is waiting for the form if they left or the session ended.
  if (!loadError.value || !root.value || !auth.user) return
  toast.show(`No pudimos abrir tu perfil. ${loadError.value}`, 'error')
  loadError.value = null
  await closeForm()
}

async function closeForm() {
  editing.value = false
  await nextTick()
  root.value?.querySelector<HTMLElement>('[data-edit-profile]')?.focus()
}

async function onCancel() {
  await closeForm()
  await onClosed()
}

function onSaved(saved: CandidateProfile) {
  profile.value = saved
  forgetLostAnswer()
  void closeForm()
}

async function onGone() {
  toast.show('Eso ya no existe. Actualizamos tu perfil.', 'error')
  await replacePage()
}

void load()
</script>

<template>
  <div ref="root" class="pb-8">
    <PageHeader title="Tu perfil">
      <LogoutButton class="lg:hidden" />
    </PageHeader>

    <AppSpinner
      v-if="loading"
      size="lg"
      label="Cargando tu perfil"
      class="w-full justify-center py-16"
    />
    <ErrorState
      v-else-if="loadError"
      class="max-w-3xl"
      title="No pudimos cargar tu perfil"
      :description="loadError"
      @retry="reload"
    />
    <ProfileForm
      v-else-if="!profile || editing"
      class="max-w-3xl"
      :profile="profile"
      @saved="onSaved"
      @cancel="onCancel"
    />
    <!-- Hidden and not removed while editing or loading again: an upload still running in the photo or
         the CV has to end up here. On a phone the facts go before them: they have nothing to focus, so
         the keyboard keeps the order of the screen. With the button that is fixed below, room for it,
         or it covers the control that Tab reaches. -->
    <div
      v-if="profile"
      v-show="isSheetShown"
      class="flex flex-col gap-3.5 lg:grid lg:grid-cols-[28.5rem_minmax(0,1fr)] lg:items-start lg:gap-20"
      :class="
        canContinue &&
        'max-lg:tall:[&_:is(button,input)]:scroll-mb-[calc(var(--spacing-menu)+8rem)]'
      "
    >
      <div class="contents flex-col gap-3.5 lg:flex">
        <template v-if="isSheetShown">
          <SplitCard as="section">
            <p v-if="profile.profession" class="mb-3 font-semibold wrap-anywhere">
              {{ profile.profession }}
            </p>
            <h2 class="text-3xl font-bold wrap-break-word" :style="{ fontSize: nameSize }">
              {{ fullName }}
            </h2>
            <p v-if="profile.bio" class="mt-4.5 wrap-anywhere whitespace-pre-line">
              {{ profile.bio }}
            </p>
            <template #actions>
              <!-- The focus comes here after saving, and the margin brings the title into view. -->
              <AppButton data-edit-profile class="scroll-mt-[50dvh]" @click="edit">
                <span>Editar<span class="sr-only"> perfil</span></span>
              </AppButton>
            </template>
          </SplitCard>
          <SplitCard v-if="toComplete">
            <p>{{ toComplete }}</p>
          </SplitCard>
          <p v-else class="px-6 pt-2 text-ink-muted">
            {{
              resumes ? 'Tienes todo para postular.' : 'Tus datos están completos para postular.'
            }}
          </p>
        </template>
        <PhotoField v-model="photoFileId" class="max-lg:order-1" />
        <ResumeSection v-model="resumes" class="max-lg:order-1" />
      </div>

      <div v-if="isSheetShown" class="contents flex-col gap-3.5 lg:flex">
        <dl
          class="flex flex-col gap-4 px-6 pt-6.5 pb-4 lg:px-0 lg:pt-6 [&_dt]:text-xs [&_dt]:text-ink-muted"
        >
          <div v-for="fact in facts" :key="fact.label">
            <dt>{{ fact.label }}</dt>
            <dd class="wrap-anywhere" :class="{ 'font-semibold': fact.value }">
              {{ fact.value || 'Sin completar' }}
            </dd>
          </div>
          <div v-if="profile.skills.length > 0">
            <dt>Maneja</dt>
            <dd class="font-semibold">
              <ul class="flex flex-wrap gap-x-1" aria-label="Habilidades">
                <li
                  v-for="skill in profile.skills"
                  :key="skill"
                  class="wrap-anywhere not-last:after:content-[',']"
                >
                  {{ skill }}
                </li>
              </ul>
            </dd>
          </div>
        </dl>

        <ExperienceSection
          v-model="profile.experiences"
          class="max-lg:order-2"
          @gone="onGone"
          @closed="onClosed"
        />
        <EducationSection
          v-model="profile.educations"
          class="max-lg:order-2"
          @gone="onGone"
          @closed="onClosed"
        />
      </div>
    </div>
    <!-- Always in sight, because the CV is far from the top of the page. White, because the page
         passes under it, as in the filters. -->
    <div v-if="canContinue" class="bottom-menu z-10 mt-2 bg-white py-2.5 lg:bottom-0 tall:sticky">
      <LinkButton
        class="w-full lg:w-auto"
        :to="{ name: 'candidate.apply', params: { id: applyingTo! } }"
      >
        Seguir con tu postulación
      </LinkButton>
    </div>
  </div>
</template>
