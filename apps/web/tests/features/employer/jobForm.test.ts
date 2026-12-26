import { JOB_CATEGORIES } from '@swipzen/shared/common'
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { useToast } from '../../../src/composables/useToast'
import { mountEmployer } from './mountEmployer'

const { toasts, dismiss } = useToast()

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const toast of toasts.value) dismiss(toast.id)
})

async function mountForm() {
  const { wrapper } = await mountEmployer('/empresa/ofertas/nueva')
  const button = (text: string) => wrapper.findAll('main button').find((b) => b.text() === text)!
  const field = (label: string) => {
    const id = wrapper
      .findAll('main label')
      .find((l) => l.text() === label)
      ?.attributes('for')
    if (!id) throw new Error(`No hay un campo «${label}»`)
    return wrapper.get(`[id="${id}"]`)
  }
  return { wrapper, button, field }
}

describe('formulario de oferta', () => {
  it('marca los campos obligatorios y deja opcionales el sueldo y Qué ofrecemos', async () => {
    const { field } = await mountForm()

    for (const label of [
      'Título *',
      'Empresa *',
      'Ubicación *',
      'Modalidad *',
      'Contrato *',
      'Categoría *',
      'Resumen *',
      'Experiencia *',
      'Perfil *',
      'Funciones *',
    ]) {
      expect(field(label).attributes('required'), label).toBeDefined()
    }
    for (const label of ['Sueldo desde', 'Hasta', 'Moneda', 'Qué ofrecemos']) {
      expect(field(label).attributes('required'), label).toBeUndefined()
    }
  })

  it.each(['Borrador', 'Publicar'])(
    '%s envía el formulario, y avisa que llega pronto',
    async (text) => {
      const { wrapper, button } = await mountForm()
      expect(button(text).attributes('type')).toBe('submit')

      await wrapper.get('main form').trigger('submit')

      expect(toasts.value.map((t) => t.message)).toEqual(['Disponible pronto'])
    },
  )

  it('la categoría sale de la lista común', async () => {
    const { field } = await mountForm()

    const options = field('Categoría *')
      .findAll('option:not([disabled])')
      .map((option) => option.text())
    expect(options).toEqual([...JOB_CATEGORIES])
  })
})
