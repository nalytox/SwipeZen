import { mount } from '@vue/test-utils'
import { COMUNAS } from '@swipzen/shared/common'
import { expect, it } from 'vitest'
import ComunaSelect from '../../../src/components/ui/ComunaSelect.vue'

const mountSelect = (props = {}) =>
  mount(ComunaSelect, { props: { label: 'Comuna', modelValue: '', ...props } })
const texts = (wrapper: ReturnType<typeof mountSelect>) =>
  wrapper.findAll('option').map((option) => option.text())

it('ofrece todas las comunas con su región, y entrega el código', async () => {
  const wrapper = mountSelect({ required: true })
  expect(texts(wrapper)[0]).toBe('Elige una comuna')
  expect(texts(wrapper)).toHaveLength(COMUNAS.length + 1)

  await wrapper.get('select').setValue('06101')

  expect(wrapper.emitted('update:modelValue')).toEqual([['06101']])
  expect(wrapper.get('select').attributes('required')).toBeDefined()
})

it('si es opcional se puede dejar sin especificar', async () => {
  const wrapper = mountSelect({ optional: true, modelValue: '06101' })
  expect(texts(wrapper)[0]).toBe('Sin especificar')
  expect(wrapper.get('span').text()).toBe("Rancagua, O'Higgins")

  await wrapper.get('select').setValue('')

  expect(wrapper.emitted('update:modelValue')).toEqual([['']])
})
