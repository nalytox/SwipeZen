<script setup lang="ts">
import type { CandidateProfile, Experience } from '@swipzen/shared/candidate'
import { nextTick, ref, useTemplateRef } from 'vue'
import { deleteExperience } from '../../../api/candidate/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppCard from '../../../components/ui/AppCard.vue'
import { useToast } from '../../../composables/useToast'
import { formatPeriod } from '../format'
import ConfirmDelete from './ConfirmDelete.vue'
import ExperienceModal from './ExperienceModal.vue'
import LoadLatestModal from './LoadLatestModal.vue'
import { withItem } from './profileItems'

const experiences = defineModel<Experience[]>({ required: true })
const emit = defineEmits<{ gone: []; closed: [] }>()

const toast = useToast()

const opening = ref<Experience | null>(null)
const editing = ref<Experience | 'new' | null>(null)
const deleting = ref<Experience | null>(null)

const header = useTemplateRef<HTMLElement>('header')
let opener: HTMLElement | null = null

const nameOf = (item: Experience) => `${item.position} en ${item.company}`

function openNew(event: MouseEvent) {
  opener = event.currentTarget as HTMLElement
  editing.value = 'new'
}

function openEdit(event: MouseEvent, item: Experience) {
  opener = event.currentTarget as HTMLElement
  opening.value = item
}

function onLoaded(latest: CandidateProfile) {
  const item = latest.experiences.find(({ id }) => id === opening.value?.id)
  opening.value = null
  if (!item) return emit('gone')
  experiences.value = withItem(experiences.value, item)
  editing.value = item
}

function openDelete(event: MouseEvent, item: Experience) {
  opener = event.currentTarget as HTMLElement
  deleting.value = item
}

async function close() {
  opening.value = null
  editing.value = null
  deleting.value = null
  emit('closed')
  await nextTick()
  // AppModal already gives the focus back, but reordering the list drops it and deleting an item
  // takes its button away.
  const target = opener?.isConnected ? opener : header.value?.querySelector('button')
  target?.focus()
}

function onSaved(saved: Experience) {
  experiences.value = withItem(experiences.value, saved)
  void close()
}

function onDeleted({ id }: Experience) {
  experiences.value = experiences.value.filter((item) => item.id !== id)
  toast.show('Borramos tu experiencia.', 'success')
  void close()
}
</script>

<template>
  <AppCard as="section">
    <div ref="header" class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3.5">
      <h2 class="text-lg font-semibold">Experiencia</h2>
      <AppButton variant="ghost" @click="openNew($event)">Agregar experiencia</AppButton>
    </div>
    <ul v-if="experiences.length > 0" class="mt-5 flex flex-col gap-6.5">
      <li v-for="item in experiences" :key="item.id">
        <h3 class="text-[1.0625rem]/[1.2] font-semibold tracking-[-0.01em] wrap-anywhere">
          {{ item.position }}
        </h3>
        <p class="mt-0.75 wrap-anywhere">{{ item.company }}</p>
        <p class="text-sm text-ink-muted">{{ formatPeriod(item.startDate, item.endDate) }}</p>
        <p v-if="item.description" class="mt-2 wrap-anywhere whitespace-pre-line">
          {{ item.description }}
        </p>
        <div class="mt-3 flex flex-wrap gap-x-6 gap-y-3.5">
          <AppButton
            variant="ghost"
            :aria-label="`Editar ${nameOf(item)}`"
            @click="openEdit($event, item)"
          >
            Editar
          </AppButton>
          <AppButton
            variant="ghost"
            :aria-label="`Borrar ${nameOf(item)}`"
            @click="openDelete($event, item)"
          >
            Borrar
          </AppButton>
        </div>
      </li>
    </ul>
    <p v-else class="mt-3 text-ink-muted">Aún no agregas experiencia.</p>

    <LoadLatestModal v-if="opening" title="Editar experiencia" @loaded="onLoaded" @close="close" />
    <ExperienceModal
      v-if="editing"
      :experience="editing === 'new' ? null : editing"
      @saved="onSaved"
      @gone="emit('gone')"
      @close="close"
    />
    <ConfirmDelete
      v-if="deleting"
      title="Borrar experiencia"
      :name="nameOf(deleting)"
      :remove="() => deleteExperience(deleting!.id)"
      @deleted="onDeleted(deleting)"
      @gone="emit('gone')"
      @close="close"
    />
  </AppCard>
</template>
