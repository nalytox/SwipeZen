<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue'
import SwipeDeck from '../../../components/swipe/SwipeDeck.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import ApplicantCard from './ApplicantCard.vue'
import { useApplicants } from './useApplicants'

const props = defineProps<{ id: string }>()

const { remaining, jobTitle, hasLoaded, hasMore, notFound, error, retry, markDecided } =
  useApplicants(() => props.id)
const root = useTemplateRef<HTMLElement>('root')

// The button that was pressed is gone with the state that showed it.
async function retryLoad() {
  void retry()
  await nextTick()
  root.value?.querySelector<HTMLElement>('h1')?.focus()
}
</script>

<template>
  <div ref="root" class="mx-auto flex w-full max-w-[28.5rem] flex-1 flex-col">
    <PageHeader compact title="Postulantes">
      <RouterLink v-if="!notFound" :to="{ name: 'employer.job.edit', params: { id } }" class="link">
        Ver oferta
      </RouterLink>
    </PageHeader>
    <!-- Keyed by job, so the card that was leaving does not stay on the next one. -->
    <SwipeDeck
      :key="id"
      :items="remaining"
      :label="jobTitle ? `Postulantes de ${jobTitle}` : 'Postulantes'"
      accept-label="Aceptar"
      reject-label="Rechazar"
      @swipe-left="markDecided($event.id)"
      @swipe-right="markDecided($event.id)"
    >
      <template #card="{ item }">
        <ApplicantCard :application="item" />
      </template>
      <!-- Also while it loads: here every state takes the height of the card. -->
      <template #empty>
        <EmptyState
          v-if="notFound"
          title="No encontramos esta oferta"
          description="Puede que ya no exista o que el enlace esté mal."
        >
          <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
        </EmptyState>
        <ErrorState
          v-else-if="error && (!hasLoaded || hasMore)"
          :title="
            hasLoaded ? 'No pudimos cargar más postulantes' : 'No pudimos cargar a tus postulantes'
          "
          :description="error"
          @retry="retryLoad"
        />
        <div v-else-if="!hasLoaded || hasMore" class="flex items-center justify-center py-12">
          <AppSpinner size="lg" label="Buscando postulantes" />
        </div>
        <EmptyState
          v-else
          title="No quedan postulantes por revisar"
          description="Cuando alguien más postule a esta oferta, aparecerá aquí."
        >
          <LinkButton :to="{ name: 'employer.home' }">Volver a mis ofertas</LinkButton>
        </EmptyState>
      </template>
    </SwipeDeck>
    <!-- Without height, so it takes none from the card. On a short phone it is further down. -->
    <div v-if="!notFound" class="h-0">
      <p role="note" class="px-2 pt-3 text-sm text-ink-muted max-lg:pb-menu lg:px-0">
        Tus decisiones todavía no se guardan. Esa parte llega pronto.
      </p>
    </div>
  </div>
</template>
