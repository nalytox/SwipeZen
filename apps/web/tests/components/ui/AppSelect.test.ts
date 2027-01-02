import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppSelect from '../../../src/components/ui/AppSelect.vue'

const options = [
  { value: 'REMOTE', label: 'Remoto' },
  { value: 'ONSITE', label: 'Presencial' },
]

describe('AppSelect', () => {
  it('muestra las opciones y emite update:modelValue', async () => {
    const wrapper = mount(AppSelect, { props: { label: 'Modalidad', modelValue: '', options } })
    const select = wrapper.get('select')
    expect(wrapper.get('label').attributes('for')).toBe(select.attributes('id'))
    expect(wrapper.findAll('option').map((o) => o.text())).toContain('Presencial')
    await select.setValue('ONSITE')
    expect(wrapper.emitted('update:modelValue')).toEqual([['ONSITE']])
  })

  it('sin nada elegido ofrece la indicación, y con algo elegido ya no', async () => {
    const wrapper = mount(AppSelect, {
      props: { label: 'Modalidad', modelValue: '', options, placeholder: 'Elige una' },
    })
    const texts = () => wrapper.findAll('option').map((option) => option.text())
    expect(texts()).toEqual(['Elige una', 'Remoto', 'Presencial'])
    expect(wrapper.get('span').text()).toBe('Elige una')

    await wrapper.setProps({ modelValue: 'ONSITE' })

    expect(texts()).toEqual(['Remoto', 'Presencial'])
    expect(wrapper.get('select').element.value).toBe('ONSITE')
    expect(wrapper.get('span').text()).toBe('Presencial')
  })

  it('lo que se ve no se lee dos veces, porque el lector ya lee la lista', () => {
    const wrapper = mount(AppSelect, { props: { label: 'Modalidad', modelValue: '', options } })

    expect(wrapper.get('span').attributes('aria-hidden')).toBe('true')
  })

  it('si una opción es dejarlo vacío, la muestra en vez de la indicación', () => {
    const wrapper = mount(AppSelect, {
      props: {
        label: 'Área',
        modelValue: '',
        options: [{ value: '', label: 'Sin especificar' }, ...options],
      },
    })

    expect(wrapper.findAll('option').map((option) => option.text())).toEqual([
      'Sin especificar',
      'Remoto',
      'Presencial',
    ])
    expect(wrapper.get('span').text()).toBe('Sin especificar')
  })
})
