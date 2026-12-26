<script setup lang="ts">
import type { EmployerProfile } from '@swipzen/shared/employer'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { ApiRequestError } from '../../../api/client'
import { getOwnProfile } from '../../../api/employer/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'
import LogoutButton from '../../auth/LogoutButton.vue'
import { formatPlace } from '../format'
import CompanyLogo from './CompanyLogo.vue'
import CompanyProfileForm from './CompanyProfileForm.vue'

const profile = ref<EmployerProfile | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
const editing = ref(false)

const toast = useToast()
const sheet = useTemplateRef<HTMLElement>('sheet')

const contact = computed(() => [
  { label: 'Correo de contacto', value: profile.value?.contactEmail },
  { label: 'Teléfono', value: profile.value?.phone },
])

async function load() {
  loading.value = true
  loadError.value = null
  try {
    profile.value = await getOwnProfile()
  } catch (error) {
    // D-022: the profile is born with its first save, so this company just has not filled it yet.
    const isNew = error instanceof ApiRequestError && error.code === 'NOT_FOUND'
    if (!isNew) loadError.value = apiErrorMessage(error)
  } finally {
    loading.value = false
  }
}

async function closeForm() {
  editing.value = false
  await nextTick()
  sheet.value?.querySelector('button')?.focus()
}

function onSaved(saved: EmployerProfile) {
  profile.value = saved
  void closeForm()
}

function onLogoFailed() {
  // The reason is on the sheet, which is hidden while the form is open.
  if (editing.value) toast.show('No pudimos actualizar el logo.', 'error')
}

void load()
</script>

<template>
  <div class="pb-8">
    <PageHeader title="Tu empresa">
      <LogoutButton class="lg:hidden" />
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
      @retry="load"
    />
    <CompanyProfileForm
      v-else-if="!profile || editing"
      :profile="profile"
      @saved="onSaved"
      @cancel="closeForm"
    />
    <!-- Hidden and not removed while editing: a logo that is still uploading has to end up here. -->
    <div
      v-if="profile"
      v-show="!editing"
      ref="sheet"
      class="lg:grid lg:grid-cols-[28.5rem_minmax(0,1fr)] lg:items-start lg:gap-20"
    >
      <CompanyLogo :profile="profile" @updated="profile = $event" @failed="onLogoFailed">
        <h2 class="text-3xl text-[length:min(var(--text-3xl),(100cqw-3rem)/6.2)] font-bold">
          {{ profile.companyName }}
        </h2>
        <p class="mt-3">
          {{ formatPlace(profile.city, profile.country) || 'Ciudad y país sin completar' }}
        </p>
        <template #actions>
          <!-- The focus comes here after saving, and the margin brings the title into view. -->
          <AppButton class="scroll-mt-[50dvh]" @click="editing = true">
            <!-- In one span, because the button leaves a gap between its children. -->
            <span>Editar<span class="sr-only"> perfil</span></span>
          </AppButton>
        </template>
      </CompanyLogo>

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
