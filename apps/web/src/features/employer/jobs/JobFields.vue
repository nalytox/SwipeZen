<script setup lang="ts">
import {
  CONTRACT_TYPES,
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  JOB_CATEGORIES,
  LANGUAGES,
  MODALITIES,
  WORK_SCHEDULES,
} from '@swipzen/shared/common'
import type { JobOfferForEmployer } from '@swipzen/shared/employer'
import AppInput from '../../../components/ui/AppInput.vue'
import AppSelect from '../../../components/ui/AppSelect.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import ComunaSelect from '../../../components/ui/ComunaSelect.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import type { FieldErrors } from '../../auth/formErrors'
import { MODALITY_LABELS } from '../../candidate/format'
import { formatAmount, NOT_ASKED, type JobForm } from './jobForm'

defineProps<{ errors: FieldErrors; saved: JobOfferForEmployer | null }>()
const form = defineModel<JobForm>({ required: true })

const toOptions = (values: readonly string[]) => values.map((value) => ({ value, label: value }))

const MODALITY_OPTIONS = MODALITIES.map((value) => ({ value, label: MODALITY_LABELS[value] }))
const CONTRACT_OPTIONS = toOptions(CONTRACT_TYPES)
const SCHEDULE_OPTIONS = toOptions(WORK_SCHEDULES)
const CATEGORY_OPTIONS = toOptions(JOB_CATEGORIES)
const EXPERIENCE_OPTIONS = toOptions(EXPERIENCE_LEVELS)
const EDUCATION_OPTIONS = toOptions([NOT_ASKED, ...EDUCATION_LEVELS])
const LANGUAGE_OPTIONS = toOptions([NOT_ASKED, ...LANGUAGES])

// An older offer may have something the list does not offer, and it has to be chosen again.
function droppedHint(list: readonly string[], value: string | null | undefined) {
  return value && !list.includes(value)
    ? `Tenías «${value}», que ya no está en la lista.`
    : undefined
}

// With the one the offer came with, which stays on the list after trying another.
const currencyOptions = toOptions([...new Set(['CLP', 'USD', 'EUR', form.value.salaryCurrency])])
</script>

<template>
  <!-- The kit lets a long text show in the bottom padding of its field, over the hint or the error. -->
  <div class="flex flex-col gap-3.5 [&_textarea]:mb-0 [&_textarea]:pb-0">
    <SplitCard tone="fields" class="[&>:first-child>:first-child]:pt-5">
      <AppInput
        v-model="form.title"
        label="Título *"
        maxlength="120"
        required
        class="text-ellipsis"
        :error="errors.title"
      />
      <AppInput
        v-model="form.companyName"
        label="Empresa *"
        autocomplete="organization"
        maxlength="120"
        required
        class="text-ellipsis"
        :error="errors.companyName"
      />
      <!-- Two fields share a row only where the longest option fits in half of it. A comuna goes with
           its region, and cutting that part would hide which one it is. -->
      <div class="grid gap-x-1 @min-[36rem]:grid-cols-2 @min-[36rem]:*:last:pl-4.5">
        <AppSelect
          v-model="form.modality"
          label="Modalidad *"
          :options="MODALITY_OPTIONS"
          placeholder="Elige una"
          required
          :error="errors.modality"
        />
        <ComunaSelect
          v-model="form.comunaCode"
          :label="form.modality === 'REMOTE' ? 'Comuna' : 'Comuna *'"
          :optional="form.modality === 'REMOTE'"
          :required="form.modality !== 'REMOTE'"
          :hint="form.modality === 'REMOTE' ? 'Opcional en un trabajo remoto.' : undefined"
          :error="errors.comunaCode"
        />
      </div>
      <div class="grid gap-x-1 @min-[26rem]:grid-cols-2 @min-[26rem]:*:last:pl-4.5">
        <AppSelect
          v-model="form.contractType"
          label="Contrato *"
          :options="CONTRACT_OPTIONS"
          placeholder="Elige uno"
          required
          :hint="droppedHint(CONTRACT_TYPES, saved?.contractType)"
          :error="errors.contractType"
        />
        <AppSelect
          v-model="form.workSchedule"
          label="Jornada *"
          :options="SCHEDULE_OPTIONS"
          placeholder="Elige una"
          required
          :hint="droppedHint(WORK_SCHEDULES, saved?.workSchedule)"
          :error="errors.workSchedule"
        />
      </div>
      <AppSelect
        v-model="form.category"
        label="Categoría *"
        :options="CATEGORY_OPTIONS"
        placeholder="Elige una"
        required
        class="pr-9!"
        :hint="droppedHint(JOB_CATEGORIES, saved?.category)"
        :error="errors.category"
      />
      <!-- And three, where an amount of seven digits does. -->
      <div
        class="grid gap-x-1 @min-[18rem]:grid-cols-2 @min-[18rem]:[&_label]:whitespace-nowrap @min-[18rem]:*:last:col-span-2 @min-[21.25rem]:grid-cols-[1.25fr_1.2fr_1fr] @min-[21.25rem]:*:not-first:pl-4.5 @min-[21.25rem]:*:last:col-span-1"
      >
        <AppInput
          v-model="form.salaryMin"
          label="Sueldo desde"
          inputmode="numeric"
          autocomplete="off"
          class="pr-2.5! text-ellipsis"
          :error="errors.salaryMin"
          @change="form.salaryMin = formatAmount(form.salaryMin)"
        />
        <AppInput
          v-model="form.salaryMax"
          label="Hasta"
          inputmode="numeric"
          autocomplete="off"
          class="pr-2.5! text-ellipsis"
          :error="errors.salaryMax"
          @change="form.salaryMax = formatAmount(form.salaryMax)"
        />
        <AppSelect
          v-model="form.salaryCurrency"
          label="Moneda"
          :options="currencyOptions"
          :error="errors.salaryCurrency"
        />
      </div>
      <AppTextarea
        v-model="form.summary"
        label="Resumen *"
        hint="Lo primero que se lee en la tarjeta. Hasta 300 caracteres."
        required
        :error="errors.summary"
      />
    </SplitCard>

    <section class="pt-3">
      <h2 class="mb-3 px-6 text-lg font-semibold lg:px-0">Lo que pides</h2>
      <SplitCard tone="fields">
        <div
          class="grid gap-x-1 *:first:rounded-t-block @min-[26rem]:grid-cols-2 @min-[26rem]:*:first:rounded-tr-none @min-[26rem]:*:last:rounded-tr-block @min-[26rem]:*:last:pl-4.5"
        >
          <AppSelect
            v-model="form.experienceLevel"
            label="Años de experiencia *"
            :options="EXPERIENCE_OPTIONS"
            placeholder="Elige una opción"
            required
            :error="errors.experienceLevel"
          />
          <AppSelect
            v-model="form.educationLevel"
            label="Estudios"
            :options="EDUCATION_OPTIONS"
            :error="errors.educationLevel"
          />
        </div>
        <AppSelect
          v-model="form.language"
          label="Otro idioma"
          :options="LANGUAGE_OPTIONS"
          :error="errors.language"
        />
        <label
          class="flex min-h-17 cursor-pointer items-center gap-2.5 bg-lilac-50 px-6 py-3.5 has-focus-visible:outline-[2.5px] has-focus-visible:-outline-offset-[2.5px] has-focus-visible:outline-ink"
        >
          <input v-model="form.isInclusive" type="checkbox" class="size-5 shrink-0 outline-none" />
          Abierta a inclusión laboral
        </label>
      </SplitCard>
    </section>

    <slot name="questions" />

    <section class="pt-3">
      <h2 class="mb-3 px-6 text-lg font-semibold lg:px-0">Descripción</h2>
      <SplitCard tone="fields">
        <AppTextarea
          v-model="form.sectionExperience"
          label="Experiencia *"
          required
          :error="errors.sectionExperience"
        />
        <AppTextarea
          v-model="form.sectionProfile"
          label="Perfil *"
          required
          :error="errors.sectionProfile"
        />
        <AppTextarea
          v-model="form.sectionResponsibilities"
          label="Funciones *"
          required
          :error="errors.sectionResponsibilities"
        />
        <AppTextarea
          v-model="form.sectionBenefits"
          label="Qué ofrecemos"
          :error="errors.sectionBenefits"
        />
        <slot />
        <template #actions><slot name="actions" /></template>
      </SplitCard>
    </section>
  </div>
</template>
