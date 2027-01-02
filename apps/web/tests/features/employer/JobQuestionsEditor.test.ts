import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import type { DraftQuestion } from '../../../src/features/employer/jobs/jobQuestions'
import JobQuestionsEditor from '../../../src/features/employer/jobs/JobQuestionsEditor.vue'

enableAutoUnmount(afterEach)

function mountEditor(drafts: DraftQuestion[] = [], locked = false) {
  const wrapper = mount(JobQuestionsEditor, {
    attachTo: document.body,
    props: {
      locked,
      modelValue: drafts,
      'onUpdate:modelValue': (modelValue: DraftQuestion[]) => wrapper.setProps({ modelValue }),
    },
  })
  const button = (name: string) => {
    const found = wrapper
      .findAll('button')
      .find((item) => (item.attributes('aria-label') ?? item.text()) === name)
    if (!found) throw new Error(`No hay un botón «${name}»`)
    return found
  }
  const questions = () => wrapper.findAll('textarea')
  const texts = () => questions().map((question) => question.element.value)
  const checked = () =>
    wrapper.findAll<HTMLInputElement>('input[type="checkbox"]').map((box) => box.element.checked)
  const write = async (...values: string[]) => {
    for (const value of values) {
      await button('Agregar pregunta').trigger('click')
      await questions().at(-1)!.setValue(value)
    }
  }
  const press = async (name: string) => {
    const found = button(name)
    found.element.focus()
    await found.trigger('click')
  }
  return { wrapper, button, questions, texts, checked, write, press }
}

describe('editor de preguntas', () => {
  it('dice para qué sirven y cuántas caben', () => {
    const { wrapper } = mountEditor()

    expect(wrapper.get('h2').text()).toBe('Preguntas Sí/No')
    expect(wrapper.text()).toContain(
      'Quien postule las responderá antes de enviar. Puedes agregar hasta 10. ' +
        'Desde la primera postulación ya no se pueden cambiar.',
    )
  })

  it('agrega una pregunta obligatoria, con el foco en su texto', async () => {
    const { wrapper, press, questions, checked } = mountEditor()
    expect(questions()).toHaveLength(0)

    await press('Agregar pregunta')

    const [question] = questions()
    expect(document.activeElement).toBe(question!.element)
    expect(wrapper.get('label').text()).toBe('Pregunta 1 *')
    expect(question!.attributes('rows')).toBe('2')
    expect(question!.attributes('required')).toBeDefined()
    expect(checked()).toEqual([true])
    await wrapper.get('input[type="checkbox"]').setValue(false)
    expect(checked()).toEqual([false])
  })

  it('con una sola pregunta solo deja quitarla', async () => {
    const { wrapper, write } = mountEditor()

    await write('Uno')

    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([
      'Quitar',
      'Agregar pregunta',
    ])
  })

  it('no deja subir la primera ni bajar la última', async () => {
    const { button, write } = mountEditor()

    await write('Uno', 'Dos')

    expect(button('Subir pregunta 1').attributes('disabled')).toBeDefined()
    expect(button('Bajar pregunta 1').attributes('disabled')).toBeUndefined()
    expect(button('Subir pregunta 2').attributes('disabled')).toBeUndefined()
    expect(button('Bajar pregunta 2').attributes('disabled')).toBeDefined()
  })

  it.each([
    ['Subir pregunta 3', ['Uno', 'Tres', 'Dos'], 'Subir pregunta 2'],
    ['Bajar pregunta 1', ['Dos', 'Uno', 'Tres'], 'Bajar pregunta 2'],
    // At an end the same button is off.
    ['Subir pregunta 2', ['Dos', 'Uno', 'Tres'], 'Bajar pregunta 1'],
    ['Bajar pregunta 2', ['Uno', 'Tres', 'Dos'], 'Subir pregunta 3'],
  ])('«%s» la mueve con su casilla y el foco la sigue', async (name, order, focused) => {
    const { wrapper, button, texts, checked, write, press } = mountEditor()
    await write('Uno', 'Dos', 'Tres')
    await wrapper.findAll('input[type="checkbox"]')[1]!.setValue(false)

    await press(name)

    expect(texts()).toEqual(order)
    expect(checked()).toEqual(order.map((text) => text !== 'Dos'))
    expect(document.activeElement).toBe(button(focused).element)
  })

  it('quita solo la pregunta elegida', async () => {
    const { wrapper, texts, checked, write, press } = mountEditor()
    await write('Uno', 'Dos', 'Tres')
    await wrapper.findAll('input[type="checkbox"]')[2]!.setValue(false)

    await press('Quitar pregunta 2')

    expect(texts()).toEqual(['Uno', 'Tres'])
    expect(checked()).toEqual([true, false])
  })

  it.each([
    ['la que ocupa su lugar', ['Uno', 'Dos', 'Tres'], 2, 'Quitar pregunta 2'],
    ['la nueva última', ['Uno', 'Dos', 'Tres'], 3, 'Quitar pregunta 2'],
    ['«Agregar pregunta» si no queda ninguna', ['Uno'], 1, 'Agregar pregunta'],
  ])('al quitar, el foco va a %s', async (_, texts, number, focused) => {
    const { button, write, press } = mountEditor()
    await write(...texts)

    await press(`Quitar pregunta ${number}`)

    expect(document.activeElement).toBe(button(focused).element)
  })

  it('no deja pasar de 10 preguntas', async () => {
    const { button, press, questions } = mountEditor()
    for (let i = 0; i < 10; i++) await press('Agregar pregunta')

    expect(questions()).toHaveLength(10)
    expect(button('Agregar pregunta').attributes('disabled')).toBeDefined()

    await press('Quitar pregunta 1')
    expect(button('Agregar pregunta').attributes('disabled')).toBeUndefined()
  })

  it('el error se ve en su pregunta aunque se mueva', async () => {
    const { wrapper, press, questions } = mountEditor([
      { key: 1, text: 'Uno', isRequired: true },
      { key: 2, text: '', isRequired: true, error: 'Este campo es obligatorio.' },
    ])
    const invalid = () => questions().map((question) => question.attributes('aria-invalid'))
    expect(invalid()).toEqual([undefined, 'true'])

    await press('Subir pregunta 2')

    expect(invalid()).toEqual(['true', undefined])
    const id = questions()[0]!.attributes('aria-describedby')
    expect(wrapper.get(`[id="${id}"]`).text()).toBe('Este campo es obligatorio.')
  })

  it('bloqueado se lee y no se edita', () => {
    const { wrapper } = mountEditor(
      [
        { key: 1, text: '¿Vives en San Fernando?', isRequired: true },
        { key: 2, text: '¿Tienes licencia?', isRequired: false },
      ],
      true,
    )

    expect(wrapper.text()).toContain(
      'Ya recibiste postulaciones, así que las preguntas no se pueden cambiar.',
    )
    expect(wrapper.text()).not.toContain('Puedes agregar hasta')
    expect(wrapper.findAll('li').map((item) => item.findAll('p').map((p) => p.text()))).toEqual([
      ['¿Vives en San Fernando?', 'Respuesta obligatoria'],
      ['¿Tienes licencia?', 'Respuesta opcional'],
    ])
    expect(wrapper.find('textarea, input, button').exists()).toBe(false)
  })

  it('bloqueado y sin preguntas, dice que no se pueden agregar', () => {
    const { wrapper } = mountEditor([], true)

    expect(wrapper.text()).toContain(
      'Ya recibiste postulaciones, así que no puedes agregar preguntas.',
    )
    expect(wrapper.find('textarea, input, button, li').exists()).toBe(false)
  })
})
