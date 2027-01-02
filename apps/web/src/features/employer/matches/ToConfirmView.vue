<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { getAccepted } from '../../../api/employer/applications'
import AppButton from '../../../components/ui/AppButton.vue'
import AppSpinner from '../../../components/ui/AppSpinner.vue'
import EmptyState from '../../../components/ui/EmptyState.vue'
import ErrorState from '../../../components/ui/ErrorState.vue'
import HalvesFigure from '../../../components/ui/HalvesFigure.vue'
import LinkButton from '../../../components/ui/LinkButton.vue'
import PageHeader from '../../../components/ui/PageHeader.vue'
import { fitWord } from '../fitWord'
import { formatName } from '../format'
import { usePages } from './usePages'
import { useShowMore } from './useShowMore'

const root = useTemplateRef<HTMLElement>('root')
const { items: applications, error, hasMore, reload, loadMore } = usePages(getAccepted)
const { loadingMore, showMore } = useShowMore(
  root,
  loadMore,
  'No pudimos cargar a más personas. Inténtalo de nuevo.',
)

// The button is about to go, so the focus waits in the title.
function retry() {
  root.value?.querySelector('h1')?.focus()
  void reload()
}

void reload()
</script>

<template>
  <div ref="root" class="w-full max-w-3xl pb-8">
    <p class="-mb-3 px-2 pt-6.5 lg:px-0">
      <RouterLink :to="{ name: 'employer.matches' }" class="link">Volver a Matches</RouterLink>
    </p>
    <PageHeader
      title="Por confirmar"
      :description="
        applications?.length
          ? 'Aceptaste a estas personas. Cuando confirmen, verás su contacto en Matches.'
          : undefined
      "
    />

    <ErrorState
      v-if="error"
      class="*:first:px-[24px]!"
      title="No pudimos cargar la lista"
      :description="error"
      @retry="retry"
    />
    <AppSpinner
      v-else-if="!applications"
      size="lg"
      label="Buscando a quién falta confirmar"
      class="w-full justify-center py-12"
    />
    <EmptyState
      v-else-if="applications.length === 0"
      class="*:first:px-[24px]!"
      title="Nadie por confirmar"
      description="Cuando aceptes a alguien, aparecerá aquí hasta que confirme."
    >
      <LinkButton :to="{ name: 'employer.home' }">Ir a Ofertas</LinkButton>
    </EmptyState>
    <template v-else>
      <ul class="flex flex-col gap-7.5 px-[8px] pt-3 lg:px-0">
        <li v-for="{ id, candidate, jobOffer } in applications" :key="id" class="flex gap-[18px]">
          <!-- Both said yes, and they still do not meet: that is the drawing of a Match. -->
          <HalvesFigure them="full" you="full" class="mt-0.5" />
          <div class="@container min-w-0 flex-1">
            <h2
              class="w-fit max-w-full leading-[1.25] font-semibold tracking-[-0.01em] has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
              :style="fitWord(formatName(candidate), '1.0625rem')"
            >
              <RouterLink
                :to="{
                  name: 'employer.application',
                  params: { id },
                  query: { desde: 'por-confirmar' },
                }"
                class="link max-w-full font-semibold outline-none"
                >{{ formatName(candidate) }}</RouterLink
              >
            </h2>
            <p class="mt-0.75 text-ink-muted" :style="fitWord(jobOffer.title, '0.875rem')">
              {{ jobOffer.title }}
            </p>
          </div>
        </li>
      </ul>

      <AppButton
        v-if="hasMore"
        variant="secondary"
        class="mt-10 w-full"
        :loading="loadingMore"
        @click="showMore"
      >
        Ver más
      </AppButton>
    </template>
  </div>
</template>
