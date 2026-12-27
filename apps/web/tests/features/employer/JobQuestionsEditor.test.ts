import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import JobQuestionsEditor, {
  type DraftQuestion,
} from '../../../src/features/employer/jobs/JobQuestionsEditor.vue'

enableAutoUnmount(afterEach)

function mountEditor() {
  const wrapper = mount(JobQuestionsEditor, {
    attachTo: document.body,
    props: {
      modelValue: [] as DraftQuestion[],
      'onUpdate:modelValue': (modelValue: DraftQuestion[]) => wrapper.setProps({ modelValue }),
    },
  })
  const button = (text: string) => wrapper.findAll('button').find((b) => b.text() === text)!
  const questions = () => wrapper.findAll<HTMLInputElement>('input[type="text"]')
  return { wrapper, button, questions }
}

describe('editor de preguntas', () => {
  it('agrega una pregunta obligatoria, con el foco en su texto y hasta 200 caracteres', async () => {
    const { wrapper, button, questions } = mountEditor()
    expect(questions()).toHaveLength(0)

    await button('Agregar pregunta').trigger('click')

    const [question] = questions()
    expect(document.activeElement).toBe(question!.element)
    expect(question!.attributes('maxlength')).toBe('200')
    expect(question!.attributes('required')).toBeDefined()
    const checkbox = wrapper.get<HTMLInputElement>('input[type="checkbox"]')
    expect(checkbox.element.checked).toBe(true)
    await checkbox.setValue(false)
    expect(checkbox.element.checked).toBe(false)
  })

  it('quita solo la pregunta elegida y conserva las demás', async () => {
    const { wrapper, button, questions } = mountEditor()
    for (const text of ['Uno', 'Dos', 'Tres']) {
      await button('Agregar pregunta').trigger('click')
      await questions().at(-1)!.setValue(text)
    }
    await wrapper.findAll('input[type="checkbox"]')[2]!.setValue(false)

    await wrapper.get('button[aria-label="Quitar pregunta 2"]').trigger('click')

    expect(questions().map((q) => q.element.value)).toEqual(['Uno', 'Tres'])
    expect(
      wrapper.findAll<HTMLInputElement>('input[type="checkbox"]').map((c) => c.element.checked),
    ).toEqual([true, false])
    expect(document.activeElement).toBe(button('Agregar pregunta').element)
  })

  it('no deja pasar de 10 preguntas', async () => {
    const { wrapper, button, questions } = mountEditor()
    for (let i = 0; i < 10; i++) await button('Agregar pregunta').trigger('click')

    expect(questions()).toHaveLength(10)
    expect(button('Agregar pregunta').attributes('disabled')).toBeDefined()

    await wrapper.get('button[aria-label="Quitar pregunta 1"]').trigger('click')
    expect(button('Agregar pregunta').attributes('disabled')).toBeUndefined()
  })
})
