<script setup lang="ts">
import type { CandidateProfile } from '@swipzen/shared/candidate'
import { ref } from 'vue'
import { getOwnProfile } from '../../../api/candidate/profile'
import AppModal from '../../../components/ui/AppModal.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import { apiErrorMessage } from '../../auth/formErrors'

// Saving replaces the whole item: starting from old data would undo what another tab saved. It is
// already the dialog, so while it loads nothing else can be opened and the focus has a place.
defineProps<{ title: string }>()
const emit = defineEmits<{ loaded: [profile: CandidateProfile]; close: [] }>()

const loadError = ref<string | null>(null)

async function load() {
  loadError.value = null
  try {
    // Once closed, Vue does not emit: a late answer opens nothing.
    emit('loaded', await getOwnProfile())
  } catch (error) {
    loadError.value = apiErrorMessage(error)
  }
}

void load()
</script>

<template>
  <AppModal :open="true" :title="title" @update:open="emit('close')">
    <ErrorState
      v-if="loadError"
      title="No pudimos traer tus datos"
      :description="loadError"
      @retry="load"
    />
    <AppSpinner v-else size="lg" label="Cargando" class="w-full justify-center py-16" />
  </AppModal>
</template>
