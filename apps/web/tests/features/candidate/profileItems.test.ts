import type { CandidateProfile, Education, Experience } from '@swipzen/shared/candidate'
import { DOMWrapper, enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startNewSession } from '../../../src/api/client'
import {
  createEducation,
  createExperience,
  deleteEducation,
  deleteExperience,
  getOwnProfile,
  getResumes,
  updateEducation,
  updateExperience,
} from '../../../src/api/candidate/profile'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountProfile, NOT_FOUND, OFFLINE, PROFILE, REFUSED } from './mountProfile'

vi.mock('../../../src/api/candidate/profile')

// West of UTC, where a plain date read in the local zone falls on the previous day.
vi.hoisted(() => {
  process.env.TZ = 'America/Santiago'
})

const [CURRENT, FIRST] = PROFILE.experiences as [Experience, Experience]
const [SCHOOL] = PROFILE.educations as [Education]
const EDIT_CURRENT = 'Editar Jefa de mantención en Frigorífico Sur'
const DELETE_CURRENT = 'Borrar Jefa de mantención en Frigorífico Sur'
const EDIT_FIRST = 'Editar Ayudante técnica en Hielos Andes'
const EDIT_SCHOOL = 'Editar Técnica de nivel medio en Liceo Industrial'
const DELETE_SCHOOL = 'Borrar Técnica de nivel medio en Liceo Industrial'

const { toasts, dismiss } = useToast()

async function mountItems() {
  const mounted = await mountProfile()
  return { ...mounted, titles: () => mounted.main.findAll('h3').map((h3) => h3.text()) }
}

const pressEscape = () => new DOMWrapper(document.body).trigger('keydown', { key: 'Escape' })

// jsdom does not have it.
const scrollIntoView = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = scrollIntoView
  // The view updates its lists in place, so each test needs its own copy.
  vi.mocked(getOwnProfile).mockResolvedValue(structuredClone(PROFILE))
  vi.mocked(getResumes).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('lo que se cierra o se guarda a medias', () => {
  it('formación: un término a medio escribir no se guarda como actualidad', async () => {
    const { click, field, description, submit } = await mountItems()

    await click(EDIT_SCHOOL)
    await field('Término').setValue('')
    Object.defineProperty(field('Término').element, 'validity', { value: { badInput: true } })
    await submit()

    expect(updateEducation).not.toHaveBeenCalled()
    expect(description('Término')).toContain('Escribe una fecha válida.')
  })

  it('formación: mientras guarda, Escape no cierra el modal', async () => {
    const answer = deferred<Education>()
    vi.mocked(updateEducation).mockReturnValueOnce(answer.promise)
    const { dialog, click, field, submit } = await mountItems()

    await click(EDIT_SCHOOL)
    await field('Área de estudio').setValue('Climatización')
    await submit()
    await pressEscape()
    await flushPromises()
    expect(dialog().exists()).toBe(true)

    answer.resolve({ ...PROFILE.educations[0]!, field: 'Climatización' })
    await flushPromises()
    expect(dialog().exists()).toBe(false)
  })

  it('mientras borra, Escape no cierra el diálogo y al terminar sale de la lista', async () => {
    const answer = deferred<void>()
    vi.mocked(deleteExperience).mockReturnValueOnce(answer.promise)
    const { main, dialog, click } = await mountItems()

    await click(DELETE_CURRENT)
    await click('Borrar')
    await pressEscape()
    await flushPromises()
    expect(dialog().exists()).toBe(true)

    answer.resolve()
    await flushPromises()
    expect(dialog().exists()).toBe(false)
    expect(main.text()).not.toContain('Jefa de mantención')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Borramos tu experiencia.' }])
  })
})

describe('experiencia', () => {
  it('muestra cada una con su periodo, y sin término dice actualidad', async () => {
    const { main, titles } = await mountItems()

    expect(titles()).toEqual(['Jefa de mantención', 'Ayudante técnica', 'Técnica de nivel medio'])
    expect(main.text()).toMatch(/ene\.? (de )?2023 – actualidad/)
    // The first day of the month: read in the local zone it would show February.
    expect(main.text()).toMatch(/mar\.? (de )?2019 – dic\.? (de )?2022/)
  })

  it('agrega una, la ordena por fecha y devuelve el foco', async () => {
    const created = {
      ...FIRST,
      id: '44444444-4444-4444-8444-444444444444',
      position: 'Instaladora',
      company: 'Clima Norte',
      startDate: '2021-05-01',
    }
    vi.mocked(createExperience).mockResolvedValue(created)
    const { dialog, button, click, field, submit, titles } = await mountItems()

    await click('Agregar experiencia')
    expect(dialog().get('h2').text()).toBe('Agregar experiencia')
    await field('Cargo *').setValue('Instaladora')
    await field('Empresa *').setValue('Clima Norte')
    await field('Inicio *').setValue('2021-05-01')
    await submit()

    expect(createExperience).toHaveBeenCalledExactlyOnceWith({
      position: 'Instaladora',
      company: 'Clima Norte',
      startDate: '2021-05-01',
      endDate: null,
      description: null,
    })
    expect(dialog().exists()).toBe(false)
    expect(titles().slice(0, 3)).toEqual(['Jefa de mantención', 'Instaladora', 'Ayudante técnica'])
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Agregamos tu experiencia.' }])
    expect(document.activeElement).toBe(button('Agregar experiencia')!.element)
  })

  it('con la misma fecha de inicio, la recién agregada va primero, como en la API', async () => {
    vi.mocked(createExperience).mockResolvedValue({
      ...CURRENT,
      id: '44444444-4444-4444-8444-444444444444',
      position: 'Instaladora',
    })
    const { click, field, submit, titles } = await mountItems()

    await click('Agregar experiencia')
    await field('Cargo *').setValue('Instaladora')
    await field('Empresa *').setValue('Frigorífico Sur')
    await field('Inicio *').setValue('2023-01-01')
    await submit()

    expect(titles().slice(0, 2)).toEqual(['Instaladora', 'Jefa de mantención'])
  })

  it('edita desde lo guardado, reordena y deja el foco en el mismo ítem', async () => {
    vi.mocked(updateExperience).mockResolvedValue({
      ...FIRST,
      startDate: '2024-01-01',
      endDate: null,
    })
    const { button, click, field, submit, titles } = await mountItems()

    await click(EDIT_FIRST)
    expect(field('Cargo *').element.value).toBe('Ayudante técnica')
    expect(field('Empresa *').element.value).toBe('Hielos Andes')
    expect(field('Término').element.value).toBe('2022-12-31')
    await field('Inicio *').setValue('2024-01-01')
    await field('Término').setValue('')
    await submit()

    expect(updateExperience).toHaveBeenCalledExactlyOnceWith(FIRST.id, {
      position: 'Ayudante técnica',
      company: 'Hielos Andes',
      startDate: '2024-01-01',
      endDate: null,
      description: null,
    })
    expect(titles().slice(0, 2)).toEqual(['Ayudante técnica', 'Jefa de mantención'])
    expect(document.activeElement).toBe(button(EDIT_FIRST)!.element)
  })

  it('con datos inválidos no llama a la API y lleva el foco al primer error', async () => {
    const { click, field, description, submit } = await mountItems()

    await click('Agregar experiencia')
    await submit()
    expect(description('Cargo *')).toBe('Este campo es obligatorio.')
    expect(description('Inicio *')).toBe('Escribe una fecha válida.')
    expect(document.activeElement).toBe(field('Cargo *').element)

    await field('Cargo *').setValue('Instaladora')
    await field('Empresa *').setValue('Clima Norte')
    await field('Inicio *').setValue('2021-05-01')
    await field('Término').setValue('2021-04-30')
    await submit()
    expect(description('Término')).toContain('El término no puede ser anterior al inicio.')
    expect(document.activeElement).toBe(field('Término').element)
    expect(createExperience).not.toHaveBeenCalled()
  })

  it('un término a medio escribir no se guarda como actualidad', async () => {
    const { click, field, description, submit } = await mountItems()

    await click(EDIT_CURRENT)
    // The browser gives an empty value for an incomplete date, and only `badInput` tells.
    Object.defineProperty(field('Término').element, 'validity', { value: { badInput: true } })
    await submit()

    expect(updateExperience).not.toHaveBeenCalled()
    expect(description('Término')).toContain('Escribe una fecha válida.')
  })

  it('si falla el guardado, el error se ve en el modal y no se pierde lo escrito', async () => {
    vi.mocked(updateExperience).mockRejectedValueOnce(OFFLINE)
    const { dialog, button, click, field, submit } = await mountItems()

    await click(EDIT_CURRENT)
    await field('Descripción').setValue('Diez cámaras a cargo.')
    button('Guardar')!.element.focus()
    await submit()

    expect(dialog().get('[role="alert"]').text()).toBe(
      'No sabemos si se guardó tu experiencia. No pudimos conectar con el servidor.',
    )
    expect(field('Descripción').element.value).toBe('Diez cámaras a cargo.')
    expect(document.activeElement).toBe(button('Guardar')!.element)
  })

  it('mientras guarda, el modal no se cierra ni envía dos veces', async () => {
    const answer = deferred<Experience>()
    vi.mocked(updateExperience).mockReturnValue(answer.promise)
    const { dialog, button, click } = await mountItems()

    await click(EDIT_CURRENT)
    const form = dialog().get('form')
    await Promise.all([form.trigger('submit'), form.trigger('submit')])
    await pressEscape()
    expect(updateExperience).toHaveBeenCalledTimes(1)
    expect(dialog().exists()).toBe(true)
    expect(button('Cancelar')!.attributes('disabled')).toBeDefined()

    answer.reject(REFUSED)
    await flushPromises()
    await pressEscape()
    await flushPromises()
    expect(dialog().exists()).toBe(false)
    expect(document.activeElement).toBe(button(EDIT_CURRENT)!.element)
  })

  it('borrar pide confirmación, y cancelar no borra', async () => {
    const { dialog, button, click, titles } = await mountItems()

    await click(DELETE_CURRENT)
    expect(dialog().text()).toContain('Jefa de mantención en Frigorífico Sur')
    await click('Cancelar')

    expect(deleteExperience).not.toHaveBeenCalled()
    expect(titles()).toContain('Jefa de mantención')
    expect(document.activeElement).toBe(button(DELETE_CURRENT)!.element)
  })

  it('el botón Borrar dice que no se podrá recuperar', async () => {
    const { button, click } = await mountItems()
    await click(DELETE_CURRENT)
    const warning = button('Borrar')!.attributes('aria-describedby') ?? ''
    expect(document.getElementById(warning)?.textContent).toContain('No podrás recuperarlo.')
  })

  it('al borrar, sale de la lista y el foco pasa a Agregar', async () => {
    vi.mocked(deleteExperience).mockResolvedValue()
    const { dialog, button, click, titles } = await mountItems()

    await click(DELETE_CURRENT)
    await click('Borrar')

    expect(deleteExperience).toHaveBeenCalledExactlyOnceWith(CURRENT.id)
    expect(dialog().exists()).toBe(false)
    expect(titles()).not.toContain('Jefa de mantención')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Borramos tu experiencia.' }])
    expect(document.activeElement).toBe(button('Agregar experiencia')!.element)
  })

  it('si falla el borrado, lo dice en el modal y la deja en la lista', async () => {
    vi.mocked(deleteExperience).mockRejectedValue(OFFLINE)
    const { dialog, click, titles } = await mountItems()

    await click(DELETE_CURRENT)
    await click('Borrar')

    expect(dialog().get('[role="alert"]').text()).toBe(
      'No sabemos si se borró. No pudimos conectar con el servidor.',
    )
    expect(titles()).toContain('Jefa de mantención')
  })

  it.each(['«Borrar»', 'el enlace que cierra'])(
    'si falla el borrado con el foco en %s, queda ahí',
    async (focused) => {
      const answer = deferred<void>()
      vi.mocked(deleteExperience).mockReturnValue(answer.promise)
      const { click, button, dialog } = await mountItems()
      await click(DELETE_CURRENT)
      await click('Borrar')
      // The button lost it while it was disabled.
      expect(document.activeElement).toBe(dialog().element)
      const close = dialog().get<HTMLElement>('header button').element
      if (focused !== '«Borrar»') close.focus()

      answer.reject(OFFLINE)
      await flushPromises()
      const expected = focused === '«Borrar»' ? button('Borrar')!.element : close
      expect(document.activeElement).toBe(expected)
    },
  )

  it.each(['editar', 'borrar'])(
    'si ya no existe al %s, avisa y vuelve a cargar',
    async (action) => {
      vi.mocked(updateExperience).mockRejectedValue(NOT_FOUND)
      vi.mocked(deleteExperience).mockRejectedValue(NOT_FOUND)
      const { main, dialog, click, submit, titles } = await mountItems()

      await click(action === 'editar' ? EDIT_CURRENT : DELETE_CURRENT)
      vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, experiences: [FIRST] })
      if (action === 'editar') await submit()
      else await click('Borrar')

      expect(dialog().exists()).toBe(false)
      expect(titles()).toEqual(['Ayudante técnica', 'Técnica de nivel medio'])
      expect(toasts.value).toMatchObject([
        { kind: 'error', message: 'Eso ya no existe. Actualizamos tu perfil.' },
      ])
      expect(document.activeElement).toBe(main.get('h1').element)
    },
  )

  it('si al agregar la API responde 404, conserva lo escrito', async () => {
    vi.mocked(createExperience).mockRejectedValue(NOT_FOUND)
    const { dialog, click, field, submit } = await mountItems()

    await click('Agregar experiencia')
    await field('Cargo *').setValue('Instaladora')
    await field('Empresa *').setValue('Clima Norte')
    await field('Inicio *').setValue('2021-05-01')
    await submit()

    expect(dialog().get('[role="alert"]').text()).toBe('No encontramos lo que buscas.')
    expect(field('Cargo *').element.value).toBe('Instaladora')
  })
})

describe('formación', () => {
  it('agrega una y la muestra primero', async () => {
    const created = {
      ...SCHOOL,
      id: '55555555-5555-4555-8555-555555555555',
      degree: 'Curso de gases',
      field: null,
      startDate: '2020-01-01',
      endDate: null,
    }
    vi.mocked(createEducation).mockResolvedValue(created)
    const { button, click, field, submit, titles } = await mountItems()

    await click('Agregar formación')
    await field('Título o curso *').setValue('Curso de gases')
    await field('Institución *').setValue('Liceo Industrial')
    await field('Inicio *').setValue('2020-01-01')
    await submit()

    expect(createEducation).toHaveBeenCalledExactlyOnceWith({
      degree: 'Curso de gases',
      institution: 'Liceo Industrial',
      field: null,
      startDate: '2020-01-01',
      endDate: null,
    })
    expect(titles().slice(2)).toEqual(['Curso de gases', 'Técnica de nivel medio'])
    expect(document.activeElement).toBe(button('Agregar formación')!.element)
  })

  it('edita desde lo guardado', async () => {
    vi.mocked(updateEducation).mockResolvedValue({ ...SCHOOL, field: 'Climatización' })
    const { main, button, click, field, submit } = await mountItems()

    await click(EDIT_SCHOOL)
    expect(field('Área de estudio').element.value).toBe('Refrigeración')
    await field('Área de estudio').setValue('Climatización')
    await submit()

    const { id, ...saved } = SCHOOL
    expect(updateEducation).toHaveBeenCalledExactlyOnceWith(id, {
      ...saved,
      field: 'Climatización',
    })
    expect(main.text()).toContain('Liceo Industrial · Climatización')
    expect(document.activeElement).toBe(button(EDIT_SCHOOL)!.element)
  })

  it('con datos inválidos o si falla, el modal sigue abierto', async () => {
    vi.mocked(updateEducation).mockRejectedValue(OFFLINE)
    const { dialog, button, click, field, description, submit } = await mountItems()

    await click(EDIT_SCHOOL)
    await field('Término').setValue('2010-01-01')
    await submit()
    expect(description('Término')).toContain('El término no puede ser anterior al inicio.')
    expect(updateEducation).not.toHaveBeenCalled()

    await field('Término').setValue('2018-12-01')
    button('Guardar')!.element.focus()
    await submit()
    expect(dialog().get('[role="alert"]').text()).toBe(
      'No sabemos si se guardó tu formación. No pudimos conectar con el servidor.',
    )
    expect(document.activeElement).toBe(button('Guardar')!.element)
  })

  it('borra con confirmación y deja la lista vacía', async () => {
    vi.mocked(deleteEducation).mockResolvedValue()
    const { main, button, click } = await mountItems()

    await click(DELETE_SCHOOL)
    await click('Borrar')

    expect(deleteEducation).toHaveBeenCalledExactlyOnceWith(SCHOOL.id)
    expect(main.text()).toContain('Aún no agregas formación.')
    expect(document.activeElement).toBe(button('Agregar formación')!.element)
  })

  it('si ya no existe, avisa y vuelve a cargar', async () => {
    vi.mocked(updateEducation).mockRejectedValue(NOT_FOUND)
    const { main, dialog, click, submit } = await mountItems()

    await click(EDIT_SCHOOL)
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, educations: [] })
    await submit()

    expect(dialog().exists()).toBe(false)
    expect(main.text()).toContain('Aún no agregas formación.')
  })
})

describe.each([
  {
    kind: 'experiencia',
    edit: EDIT_CURRENT,
    remove: DELETE_CURRENT,
    label: 'Empresa *',
    old: 'Frigorífico Sur',
    update: updateExperience,
    otherTab: { experiences: [{ ...CURRENT, company: 'Frío Total' }, FIRST] },
    otherTabDeleted: { experiences: [FIRST] },
    title: 'Jefa de mantención',
  },
  {
    kind: 'formación',
    edit: EDIT_SCHOOL,
    remove: DELETE_SCHOOL,
    label: 'Institución *',
    old: 'Liceo Industrial',
    update: updateEducation,
    otherTab: { educations: [{ ...SCHOOL, institution: 'Frío Total' }] },
    otherTabDeleted: { educations: [] },
    title: 'Técnica de nivel medio',
  },
])('abrir para editar: $kind', (item) => {
  const latest = (change: Partial<CandidateProfile>) => ({ ...structuredClone(PROFILE), ...change })

  async function mountOpening() {
    const answer = deferred<CandidateProfile>()
    const screen = await mountItems()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)
    await screen.click(item.edit)
    return { ...screen, answer }
  }

  it('espera lo último guardado y parte de ahí, aunque haya sido en otra pestaña', async () => {
    const { main, dialog, button, click, field, answer } = await mountOpening()
    expect(dialog().get('[role="status"]').text()).toBe('Cargando')
    expect(dialog().find('form').exists()).toBe(false)
    expect(dialog().element.contains(document.activeElement)).toBe(true)

    answer.resolve(latest(item.otherTab))
    await flushPromises()
    expect(field(item.label).element.value).toBe('Frío Total')
    expect(dialog().element.contains(document.activeElement)).toBe(true)

    await click('Cancelar')
    expect(main.text()).toContain('Frío Total')
    expect(document.activeElement).toBe(button(item.edit.replace(item.old, 'Frío Total'))!.element)
  })

  it('si no puede traerlo, lo dice, deja reintentar y no abre con lo viejo', async () => {
    const { dialog, click, field, answer } = await mountOpening()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(dialog().get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')
    expect(dialog().find('form').exists()).toBe(false)

    const retry = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(retry.promise)
    await click('Reintentar')
    expect(dialog().find('[role="alert"]').exists()).toBe(false)
    expect(dialog().element.contains(document.activeElement)).toBe(true)
    retry.resolve(latest(item.otherTab))
    await flushPromises()
    expect(field(item.label).element.value).toBe('Frío Total')
  })

  it.each(['sale bien', 'falla'])('si se cierra antes y después %s, no pasa nada', async (how) => {
    const { dialog, button, answer } = await mountOpening()
    await pressEscape()
    expect(dialog().exists()).toBe(false)
    expect(document.activeElement).toBe(button(item.edit)!.element)

    if (how === 'falla') answer.reject(OFFLINE)
    else answer.resolve(latest({}))
    await flushPromises()
    expect(dialog().exists()).toBe(false)
    expect(toasts.value).toEqual([])
  })

  it('si otra pestaña la borró, avisa y vuelve a cargar', async () => {
    const { main, dialog, titles, answer } = await mountOpening()
    vi.mocked(getOwnProfile).mockResolvedValue(latest(item.otherTabDeleted))
    answer.resolve(latest(item.otherTabDeleted))
    await flushPromises()

    expect(dialog().exists()).toBe(false)
    expect(titles()).not.toContain(item.title)
    expect(toasts.value).toMatchObject([
      { kind: 'error', message: 'Eso ya no existe. Actualizamos tu perfil.' },
    ])
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it.each([
    ['con clic en el botón, el foco vuelve a él', 'Guardar'],
    ['con Enter en un campo, el foco sigue en ese campo', 'Término'],
    ['y la persona ya lo movió, no se lo quita', 'Salir'],
  ])('si falla el guardado %s', async (_case, where) => {
    const answer = deferred<Experience & Education>()
    vi.mocked(item.update).mockReturnValue(answer.promise)
    const { dialog, button, click, field, submit } = await mountItems()
    await click(item.edit)
    const target = {
      Guardar: button('Guardar')!,
      Término: field('Término'),
      Salir: dialog().get<HTMLElement>('header button'),
    }[where]!.element
    if (where === 'Término') target.focus()
    else button('Guardar')!.element.focus()
    await submit()
    // The dialog takes the focus of a button that gets disabled.
    if (where !== 'Término') expect(document.activeElement).toBe(dialog().element)
    if (where === 'Salir') target.focus()

    answer.reject(OFFLINE)
    await flushPromises()
    expect(document.activeElement).toBe(target)
    // Next to the button, which can be off screen.
    expect(scrollIntoView.mock.contexts).toEqual([dialog().get('[role="alert"]').element])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('mientras guarda no deja escribir, sin perder el foco ni lo escrito', async () => {
    const answer = deferred<Experience & Education>()
    vi.mocked(item.update).mockReturnValue(answer.promise)
    const { dialog, click, field, submit } = await mountItems()
    await click(item.edit)
    await field(item.label).setValue('Clima Norte')
    field(item.label).element.focus()
    const locked = () =>
      dialog()
        .findAll<HTMLInputElement>('input, textarea')
        .map(({ element }) => element.readOnly)
    expect(locked()).not.toContain(true)

    await submit()
    expect(locked()).not.toContain(false)
    expect(document.activeElement).toBe(field(item.label).element)

    answer.reject(OFFLINE)
    await flushPromises()
    expect(locked()).not.toContain(true)
    expect(field(item.label).element.value).toBe('Clima Norte')
  })
})

describe.each([
  ['experiencia', EDIT_CURRENT, 'Cargo *'],
  ['formación', EDIT_SCHOOL, 'Título o curso *'],
])('cerrar sin guardar el formulario de %s', (_name, edit, label) => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sin cambios se cierra sin preguntar', async () => {
    const confirm = vi.fn()
    vi.stubGlobal('confirm', confirm)
    const { dialog, click } = await mountItems()
    await click(edit)

    await pressEscape()

    expect(confirm).not.toHaveBeenCalled()
    expect(dialog().exists()).toBe(false)
  })

  it('con cambios pregunta antes, y si se arrepiente conserva lo escrito', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { dialog, click, field } = await mountItems()
    await click(edit)
    await field(label).setValue('Otro título')

    await pressEscape()
    expect(confirm).toHaveBeenCalledOnce()
    expect(field(label).element.value).toBe('Otro título')

    confirm.mockReturnValue(true)
    await pressEscape()
    expect(dialog().exists()).toBe(false)
  })

  it('con cambios también pregunta, una sola vez, al ir a otra pantalla o recargar', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    const { router, click, field } = await mountItems()
    const reload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented ? 'pregunta' : 'recarga'
    }
    await click(edit)
    expect(reload()).toBe('recarga')
    await field(label).setValue('Otro título')
    expect(reload()).toBe('pregunta')

    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
    expect(field(label).element.value).toBe('Otro título')

    confirm.mockReturnValue(true)
    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(reload()).toBe('recarga')
  })
})

describe.each([
  {
    kind: 'experiencia',
    edit: EDIT_CURRENT,
    update: updateExperience,
    refused: 'No guardamos tu experiencia.',
    unsure: 'No sabemos si se guardó tu experiencia.',
  },
  {
    kind: 'formación',
    edit: EDIT_SCHOOL,
    update: updateEducation,
    refused: 'No guardamos tu formación.',
    unsure: 'No sabemos si se guardó tu formación.',
  },
])('salir mientras se guarda: $kind', ({ edit, update, refused, unsure }) => {
  const saved = { ...CURRENT, ...SCHOOL }

  async function leaveSaving() {
    const answer = deferred<Experience & Education>()
    vi.mocked(update).mockReturnValue(answer.promise)
    const { click, submit, leave } = await mountItems()
    await click(edit)
    await submit()
    leave()
    return answer
  }

  it.each([
    ['se pierde la respuesta', OFFLINE, unsure],
    ['ya no existe', NOT_FOUND, refused],
  ])('si %s, lo avisa', async (_case, error, failure) => {
    const answer = await leaveSaving()
    answer.reject(error)
    await flushPromises()

    expect(toasts.value).toMatchObject([{ kind: 'error', message: `${failure} ${error.message}` }])
  })

  it.each(['falla', 'sale bien'])('si %s con otra sesión ya abierta, no avisa', async (result) => {
    const answer = await leaveSaving()
    startNewSession()
    if (result === 'falla') answer.reject(OFFLINE)
    else answer.resolve(saved)
    await flushPromises()

    expect(toasts.value).toEqual([])
  })
})

describe.each([
  {
    kind: 'experiencia',
    remove: DELETE_CURRENT,
    request: deleteExperience,
    notice: 'No sabemos si se borró «Jefa de mantención en Frigorífico Sur». Revísalo en Perfil.',
  },
  {
    kind: 'formación',
    remove: DELETE_SCHOOL,
    request: deleteEducation,
    notice:
      'No sabemos si se borró «Técnica de nivel medio en Liceo Industrial». Revísalo en Perfil.',
  },
])('salir mientras se borra: $kind', ({ remove, request, notice }) => {
  async function mountDeleting() {
    const answer = deferred<void>()
    vi.mocked(request).mockReturnValue(answer.promise)
    const screen = await mountItems()
    await screen.click(remove)
    await screen.click('Borrar')
    return { ...screen, answer }
  }

  async function leaveDeleting() {
    const { leave, answer } = await mountDeleting()
    leave()
    return answer
  }

  it('si la API lo rechazó, dice que no se borró', async () => {
    const answer = await leaveDeleting()
    answer.reject(REFUSED)
    await flushPromises()
    const [, name] = notice.match(/(«.+»)/)!
    expect(toasts.value).toMatchObject([
      { kind: 'error', message: `No borramos ${name}. Demasiados intentos.` },
    ])
  })

  it('si falla mientras la otra pantalla se descarga, avisa al llegar', async () => {
    const { router, answer } = await mountDeleting()
    const download = deferred<{ template: string }>()
    router.addRoute({ path: '/lenta', component: () => download.promise })
    const arrival = router.push('/lenta')
    await flushPromises()

    answer.reject(OFFLINE)
    await flushPromises()
    expect(toasts.value).toEqual([])

    download.resolve({ template: '<p />' })
    await arrival
    await flushPromises()
    expect(toasts.value).toMatchObject([{ kind: 'error', message: notice }])
  })

  it('si falla, lo avisa', async () => {
    const answer = await leaveDeleting()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(toasts.value).toMatchObject([{ kind: 'error', message: notice }])
  })

  it('si ya no existía, no avisa: quedó como quería', async () => {
    const answer = await leaveDeleting()
    answer.reject(NOT_FOUND)
    await flushPromises()
    expect(toasts.value).toEqual([])
  })

  it('si falla con otra sesión ya abierta, no avisa', async () => {
    const answer = await leaveDeleting()
    startNewSession()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(toasts.value).toEqual([])
  })
})

describe.each([
  {
    kind: 'experiencia',
    add: 'Agregar experiencia',
    edit: EDIT_CURRENT,
    remove: DELETE_CURRENT,
    fields: ['Cargo *', 'Empresa *'],
    requests: { agrega: createExperience, edita: updateExperience, borra: deleteExperience },
    after: { experiences: [{ ...FIRST, position: 'Lo último' }] },
  },
  {
    kind: 'formación',
    add: 'Agregar formación',
    edit: EDIT_SCHOOL,
    remove: DELETE_SCHOOL,
    fields: ['Título o curso *', 'Institución *'],
    requests: { agrega: createEducation, edita: updateEducation, borra: deleteEducation },
    after: { educations: [{ ...SCHOOL, degree: 'Lo último' }] },
  },
])('salir o cerrar sin la respuesta de lo que se guarda: $kind', (item) => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  type Action = keyof typeof item.requests
  type Screen = Awaited<ReturnType<typeof mountItems>>

  async function send(action: Action, { click, field, submit }: Screen) {
    if (action === 'borra') {
      await click(item.remove)
      await click('Borrar')
    } else {
      await click(action === 'agrega' ? item.add : item.edit)
      for (const label of item.fields) await field(label).setValue('Clima Norte')
      await field('Inicio *').setValue('2015-03-01')
      await submit()
    }
  }

  const latest = () => ({ ...structuredClone(PROFILE), ...item.after })

  it.each(['agrega', 'edita', 'borra'] as const)('si %s, espera la respuesta', async (action) => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    const answer = deferred<never>()
    vi.mocked(item.requests[action]).mockReturnValue(answer.promise)
    const screen = await mountItems()
    const { main, router, titles } = screen
    await send(action, screen)
    expect(item.requests[action]).toHaveBeenCalledOnce()
    await router.push('/candidato/postulaciones')
    await router.push('/candidato/perfil')
    await flushPromises()
    expect(main.get('[role="status"]').text()).toBe('Cargando tu perfil')

    vi.mocked(getOwnProfile).mockResolvedValue(latest())
    answer.reject(OFFLINE)
    await flushPromises()
    expect(titles()).toContain('Lo último')
  })

  it.each([
    ['agrega', 'No sabemos si se guardó'],
    ['edita', 'No sabemos si se guardó'],
    ['borra', 'No sabemos si se borró'],
  ] as const)('si %s y se pierde, al cancelar muestra lo último', async (action, notice) => {
    vi.mocked(item.requests[action]).mockRejectedValue(OFFLINE)
    const screen = await mountItems()
    const { main, dialog, click, titles } = screen
    await send(action, screen)
    expect(dialog().get('[role="alert"]').text()).toContain(notice)

    vi.mocked(getOwnProfile).mockResolvedValue(latest())
    await click('Cancelar')
    expect(dialog().exists()).toBe(false)
    expect(titles()).toContain('Lo último')
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it.each(['agrega', 'edita', 'borra'] as const)(
    'si %s y la API lo rechaza, al cancelar no vuelve a pedir nada',
    async (action) => {
      vi.mocked(item.requests[action]).mockRejectedValue(REFUSED)
      const screen = await mountItems()
      await send(action, screen)
      expect(screen.dialog().get('[role="alert"]').text()).toBe('Demasiados intentos.')

      const calls = vi.mocked(getOwnProfile).mock.calls.length
      await screen.click('Cancelar')
      expect(getOwnProfile).toHaveBeenCalledTimes(calls)
    },
  )

  it('si al agregar se pierde y al reintentar se guarda, muestra las dos', async () => {
    const created = { ...CURRENT, ...SCHOOL, id: '44444444-4444-4444-8444-444444444444' }
    vi.mocked(item.requests.agrega).mockRejectedValueOnce(OFFLINE).mockResolvedValueOnce(created)
    const screen = await mountItems()
    await send('agrega', screen)
    vi.mocked(getOwnProfile).mockResolvedValue(latest())
    await screen.submit()
    expect(screen.titles()).toContain('Lo último')
  })
})
