<script setup lang="ts">
import { MAX_JOB_QUESTIONS } from '@swipzen/shared/employer'
import { nextTick, useTemplateRef } from 'vue'
import AppButton from '../../../components/ui/AppButton.vue'
import AppTextarea from '../../../components/ui/AppTextarea.vue'
import SplitCard from '../../../components/ui/SplitCard.vue'
import { newDraft, type DraftQuestion } from './jobQuestions'

type Step = -1 | 1

defineProps<{ locked?: boolean }>()
const questions = defineModel<DraftQuestion[]>({ required: true })

const root = useTemplateRef<HTMLElement>('root')

function find(selector: string) {
  return root.value?.querySelector<HTMLButtonElement | HTMLTextAreaElement>(selector)
}

async function focus(selector: string) {
  await nextTick()
  find(selector)?.focus()
}

function add() {
  questions.value = [...questions.value, newDraft()]
  void focus('li:last-child textarea')
}

function update(key: number, changes: Partial<Omit<DraftQuestion, 'key'>>) {
  questions.value = questions.value.map((q) => (q.key === key ? { ...q, ...changes } : q))
}

let changedAt = -Infinity

// After moving or removing, another button is under the pointer, and a double click would press it.
// With the keyboard (detail is 0) the focus follows the question, and repeating is on purpose.
function isQuickClick(event: MouseEvent) {
  return event.detail > 0 && performance.now() - changedAt < 500
}

// Moving an element takes the focus away from it.
async function move(index: number, step: Step, event: MouseEvent) {
  if (isQuickClick(event)) return
  const next = [...questions.value]
  const [moved] = next.splice(index, 1)
  if (!moved) return
  changedAt = performance.now()
  next.splice(index + step, 0, moved)
  questions.value = next
  await nextTick()
  const button = (to: number) => find(`[data-question="${moved.key}"] [data-step="${to}"]`)
  const same = button(step)
  const target = same?.disabled ? button(-step) : same
  target?.focus()
}

function remove(index: number, event: MouseEvent) {
  if (isQuickClick(event)) return
  changedAt = performance.now()
  const next = questions.value.filter((_, at) => at !== index)
  questions.value = next
  // The clicked button is gone. The one that takes its place keeps the person where they were.
  const neighbour = next[index] ?? next.at(-1)
  void focus(neighbour ? `[data-question="${neighbour.key}"] [data-remove]` : '[data-add-question]')
}

function onRequiredChange(key: number, event: Event) {
  if (event.target instanceof HTMLInputElement) update(key, { isRequired: event.target.checked })
}
</script>

<template>
  <section ref="root" class="pt-3">
    <h2 class="mb-3 px-6 text-lg font-semibold lg:px-0">Preguntas Sí/No</h2>
    <p class="mb-3 px-6 text-sm text-ink-muted lg:px-0">
      <template v-if="!locked">
        Quien postule las responderá antes de enviar. Puedes agregar hasta {{ MAX_JOB_QUESTIONS }}.
        Desde la primera postulación ya no se pueden cambiar.
      </template>
      <template v-else-if="questions.length > 0">
        Ya recibiste postulaciones, así que las preguntas no se pueden cambiar.
      </template>
      <template v-else>Ya recibiste postulaciones, así que no puedes agregar preguntas.</template>
    </p>

    <SplitCard v-if="locked && questions.length > 0" tone="soft">
      <ol class="flex flex-col gap-4">
        <li v-for="question in questions" :key="question.key">
          <p class="font-semibold wrap-break-word">{{ question.text }}</p>
          <p class="text-sm text-ink-muted">
            {{ question.isRequired ? 'Respuesta obligatoria' : 'Respuesta opcional' }}
          </p>
        </li>
      </ol>
    </SplitCard>

    <div v-else-if="!locked" class="flex flex-col gap-3.5">
      <ul v-if="questions.length > 0" class="flex flex-col gap-3.5">
        <li
          v-for="(question, index) in questions"
          :key="question.key"
          :data-question="question.key"
        >
          <fieldset class="min-w-0">
            <legend class="sr-only">Pregunta {{ index + 1 }}</legend>
            <SplitCard tone="fields">
              <!-- It grows with the text: on a phone, two lines would hide the start of a long one. -->
              <AppTextarea
                class="field-sizing-content min-h-[2lh]"
                :model-value="question.text"
                :label="`Pregunta ${index + 1} *`"
                :rows="2"
                required
                :error="question.error"
                @update:model-value="update(question.key, { text: $event })"
              />
              <label
                class="flex min-h-17 cursor-pointer items-center gap-2.5 bg-lilac-50 px-6 py-3.5 @max-[9rem]:flex-wrap @max-[9rem]:pr-2.5 has-focus-visible:outline-[2.5px] has-focus-visible:-outline-offset-[2.5px] has-focus-visible:outline-ink"
              >
                <input
                  type="checkbox"
                  class="size-5 shrink-0 outline-none"
                  :checked="question.isRequired"
                  @change="onRequiredChange(question.key, $event)"
                />
                Respuesta obligatoria
              </label>
              <template #actions>
                <template v-if="questions.length > 1">
                  <AppButton
                    variant="secondary"
                    data-step="-1"
                    :disabled="index === 0"
                    :aria-label="`Subir pregunta ${index + 1}`"
                    @click="move(index, -1, $event)"
                  >
                    Subir
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    data-step="1"
                    :disabled="index === questions.length - 1"
                    :aria-label="`Bajar pregunta ${index + 1}`"
                    @click="move(index, 1, $event)"
                  >
                    Bajar
                  </AppButton>
                </template>
                <AppButton
                  variant="secondary"
                  class="grow-1!"
                  data-remove
                  :aria-label="`Quitar pregunta ${index + 1}`"
                  @click="remove(index, $event)"
                >
                  Quitar
                </AppButton>
              </template>
            </SplitCard>
          </fieldset>
        </li>
      </ul>

      <AppButton
        variant="secondary"
        data-add-question
        :disabled="questions.length >= MAX_JOB_QUESTIONS"
        @click="add"
      >
        Agregar pregunta
      </AppButton>
    </div>
  </section>
</template>
