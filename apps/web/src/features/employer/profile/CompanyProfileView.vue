<script setup lang="ts">
import type { EmployerProfile } from '@swipzen/shared/employer'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { ApiRequestError, currentSession } from '../../../api/client'
import { getOwnProfile } from '../../../api/employer/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import LogoutButton from '../../auth/LogoutButton.vue'
import { forgetLostAnswer, hasLostAnswer, waitForSaves } from '../../candidate/profile/runningSaves'
import CompanyCard from './CompanyCard.vue'
import CompanyImageEditor from './CompanyImageEditor.vue'
import CompanyProfileForm from './CompanyProfileForm.vue'

const STILL_SAVING = 'Tus últimos cambios aún se están guardando. Espera un momento y reintenta.'

const profile = ref<EmployerProfile | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
// Asking for what was saved last before editing it.
const opening = ref(false)
// What takes the place of the sheet.
const editing = ref<'profile' | 'image' | null>(null)
const newPhoto = ref<File | null>(null)

const toast = useToast()
const root = useTemplateRef<HTMLElement>('root')
const sheet = useTemplateRef<HTMLElement>('sheet')

const isSheetShown = computed(() => !loading.value && !loadError.value && !editing.value)

const contact = computed(() => [
  { label: 'Correo de contacto', value: profile.value?.contactEmail },
  { label: 'Teléfono', value: profile.value?.phone },
])

// Brings what was saved last, or gives the reason why it cannot.
async function refresh(): Promise<string | null> {
  const session = currentSession()
  try {
    // With what was there before, saving again would undo the save that is on its way.
    const isSaved = await waitForSaves()
    if (session !== currentSession()) return null
    if (!isSaved) return STILL_SAVING
    forgetLostAnswer()
    const logoBefore = profile.value?.logoFileId
    const answer = await getOwnProfile()
    // A logo that finished uploading while this answer was on its way is newer than what it says.
    const logoFileId = profile.value?.logoFileId
    profile.value =
      logoFileId === logoBefore ? answer : { ...answer, logoFileId: logoFileId ?? null }
    return null
  } catch (error) {
    // D-022: the profile is born with its first save, so this company just has not filled it yet.
    const isNew = error instanceof ApiRequestError && error.code === 'NOT_FOUND'
    return isNew ? null : apiErrorMessage(error)
  }
}

async function load() {
  loading.value = true
  loadError.value = null
  const session = currentSession()
  const failure = await refresh()
  // If the session ended, the empty form would show up while the login page arrives.
  if (session !== currentSession()) return
  loadError.value = failure
  loading.value = false
}

// The button is about to go, so the focus waits in the title.
async function reload() {
  root.value?.querySelector('h1')?.focus()
  await load()
}

// Saving replaces the whole profile: starting from old data would undo what another tab saved.
async function edit() {
  opening.value = true
  const session = currentSession()
  const failure = await refresh()
  opening.value = false
  // Nobody is waiting for the form if they left, went on to the image or the session ended.
  if (!root.value || editing.value || session !== currentSession()) return
  if (!failure) {
    editing.value = 'profile'
    return
  }
  toast.show(`No pudimos abrir el perfil. ${failure}`, 'error')
  await nextTick()
  // The button lost the focus while it was disabled.
  if (document.activeElement === document.body) focusSheet('edit-profile')
}

function focusSheet(link: 'edit-profile' | 'image-link') {
  sheet.value?.querySelector<HTMLElement>(`[data-${link}]`)?.focus()
}

let returnedAt = -Infinity

// «Cerrar sesión» shows up where «Cancelar» was, right under a second tap.
function ignoreQuickClick(event: MouseEvent) {
  if (performance.now() - returnedAt < 500) event.stopPropagation()
}

async function backToSheet(link: 'edit-profile' | 'image-link') {
  returnedAt = performance.now()
  editing.value = null
  await nextTick()
  focusSheet(link)
}

async function onCancelProfile() {
  await backToSheet('edit-profile')
  // A save without an answer may have arrived: what the sheet shows would be old.
  if (!hasLostAnswer()) return
  void load()
  await nextTick()
  root.value?.querySelector('h1')?.focus()
}

function onSaved(saved: EmployerProfile) {
  profile.value = saved
  forgetLostAnswer()
  void backToSheet('edit-profile')
}

function editImage(file: File | null) {
  newPhoto.value = file
  editing.value = 'image'
}

// Only what changed: the logo and the image can be uploading at once, and either answer can come last.
function update(changes: Partial<EmployerProfile>) {
  if (profile.value) profile.value = { ...profile.value, ...changes }
}

function onImageUpdated({ imageFileId, imageShape }: EmployerProfile) {
  update({ imageFileId, imageShape })
  void backToSheet('image-link')
}

function onLogoFailed() {
  // The reason is on the sheet, which is hidden while something is being edited.
  if (editing.value) toast.show('No pudimos actualizar el logo.', 'error')
}

void load()
</script>

<template>
  <div ref="root" class="pb-8">
    <PageHeader v-if="editing !== 'image'" title="Tu empresa">
      <LogoutButton class="lg:hidden" @click.capture="ignoreQuickClick" />
    </PageHeader>

    <AppSpinner
      v-if="loading"
      size="lg"
      label="Cargando el perfil"
      class="w-full justify-center py-16"
    />
    <ErrorState
      v-else-if="loadError"
      class="max-w-3xl"
      title="No pudimos cargar el perfil"
      :description="loadError"
      @retry="reload"
    />
    <CompanyProfileForm
      v-else-if="!profile || editing === 'profile'"
      :profile="profile"
      @saved="onSaved"
      @cancel="onCancelProfile"
    />
    <CompanyImageEditor
      v-else-if="editing === 'image'"
      :profile="profile"
      :new-photo="newPhoto"
      @updated="onImageUpdated"
      @cancel="backToSheet('image-link')"
    />
    <!-- Hidden and not removed while editing: a logo that is still uploading has to end up here. -->
    <div
      v-if="profile"
      v-show="isSheetShown"
      ref="sheet"
      class="lg:grid lg:grid-cols-[28.5rem_minmax(0,1fr)] lg:items-start lg:gap-20"
    >
      <CompanyCard
        :profile="profile"
        @logo-updated="update({ logoFileId: $event.logoFileId })"
        @logo-failed="onLogoFailed"
        @edit-image="editImage"
      >
        <template #actions>
          <!-- The focus comes here after saving, and the margin brings the title into view. -->
          <AppButton data-edit-profile class="scroll-mt-[50dvh]" :loading="opening" @click="edit">
            <!-- In one span, because the button leaves a gap between its children. -->
            <span>Editar<span class="sr-only"> perfil</span></span>
          </AppButton>
        </template>
      </CompanyCard>

      <div class="px-6 pt-6.5 lg:px-0 lg:pt-6">
        <p v-if="profile.description" class="max-w-prose whitespace-pre-line">
          {{ profile.description }}
        </p>
        <p v-else class="text-ink-muted">Descripción sin completar</p>

        <dl class="mt-5.5">
          <dt class="text-xs text-ink-muted">Sitio web</dt>
          <dd v-if="profile.website">
            <a
              :href="profile.website"
              target="_blank"
              rel="noopener noreferrer"
              class="link max-w-full"
              >{{ profile.website }}</a
            >
          </dd>
          <dd v-else>Sin completar</dd>
        </dl>

        <section class="pt-8">
          <h2 class="text-lg font-semibold">Contacto</h2>
          <p class="mt-1 text-ink-muted">
            El correo y el teléfono solo los ven las personas con las que haces Match.
          </p>
          <dl class="mt-4 flex flex-col gap-4">
            <div v-for="{ label, value } in contact" :key="label">
              <dt class="text-xs text-ink-muted">{{ label }}</dt>
              <dd :class="{ 'font-semibold': value }">{{ value ?? 'Sin completar' }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>
