<script setup lang="ts">
import type { Education } from '@swipzen/shared/candidate'
import { nextTick, ref, useTemplateRef } from 'vue'
import { deleteEducation } from '../../../api/candidate/profile'
import AppButton from '../../../components/ui/AppButton.vue'
import AppCard from '../../../components/ui/AppCard.vue'
import { useToast } from '../../../composables/useToast'
import { formatPeriod } from '../format'
import ConfirmDelete from './ConfirmDelete.vue'
import EducationModal from './EducationModal.vue'
import { withItem } from './profileItems'

const educations = defineModel<Education[]>({ required: true })
const emit = defineEmits<{ gone: [] }>()

const toast = useToast()

const editing = ref<Education | 'new' | null>(null)
const deleting = ref<Education | null>(null)

const header = useTemplateRef<HTMLElement>('header')
let opener: HTMLElement | null = null

const nameOf = (item: Education) => `${item.degree} en ${item.institution}`

function openForm(event: MouseEvent, item: Education | 'new') {
  opener = event.currentTarget as HTMLElement
  editing.value = item
}

function openDelete(event: MouseEvent, item: Education) {
  opener = event.currentTarget as HTMLElement
  deleting.value = item
}

async function close() {
  editing.value = null
  deleting.value = null
  await nextTick()
  // AppModal already gives the focus back, but reordering the list drops it and deleting an item
  // takes its button away.
  const target = opener?.isConnected ? opener : header.value?.querySelector('button')
  target?.focus()
}

function onSaved(saved: Education) {
  educations.value = withItem(educations.value, saved)
  void close()
}

function onDeleted({ id }: Education) {
  educations.value = educations.value.filter((item) => item.id !== id)
  toast.show('Borramos tu formación.', 'success')
  void close()
}
</script>

<template>
  <AppCard as="section">
    <div ref="header" class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3.5">
      <h2 class="text-lg font-semibold">Formación</h2>
      <AppButton variant="ghost" @click="openForm($event, 'new')">Agregar formación</AppButton>
    </div>
    <ul v-if="educations.length > 0" class="mt-5 flex flex-col gap-6.5">
      <li v-for="item in educations" :key="item.id">
        <h3 class="text-[1.0625rem]/[1.2] font-semibold tracking-[-0.01em] wrap-anywhere">
          {{ item.degree }}
        </h3>
        <p class="mt-0.75 wrap-anywhere">
          {{ item.institution }}<template v-if="item.field"> · {{ item.field }}</template>
        </p>
        <p class="text-sm text-ink-muted">{{ formatPeriod(item.startDate, item.endDate) }}</p>
        <div class="mt-3 flex flex-wrap gap-x-6 gap-y-3.5">
          <AppButton
            variant="ghost"
            :aria-label="`Editar ${nameOf(item)}`"
            @click="openForm($event, item)"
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
    <p v-else class="mt-3 text-ink-muted">Aún no agregas formación.</p>

    <EducationModal
      v-if="editing"
      :education="editing === 'new' ? null : editing"
      @saved="onSaved"
      @gone="emit('gone')"
      @close="close"
    />
    <ConfirmDelete
      v-if="deleting"
      title="Borrar formación"
      :name="nameOf(deleting)"
      :remove="() => deleteEducation(deleting!.id)"
      failure="No sabemos si se borró tu formación. Revísala en Perfil."
      @deleted="onDeleted(deleting)"
      @gone="emit('gone')"
      @close="close"
    />
  </AppCard>
</template>
