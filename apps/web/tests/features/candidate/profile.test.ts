import { JOB_CATEGORIES } from '@swipzen/shared/common'
import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getOwnProfile, getResumes, saveOwnProfile } from '../../../src/api/candidate/profile'
import { useToast } from '../../../src/composables/useToast'
import { isNative } from '../../../src/native/platform'
import { deferred } from '../../deferred'
import { mountProfile, NOT_FOUND, OFFLINE, PROFILE } from './mountProfile'

vi.mock('../../../src/api/candidate/profile')
vi.mock('../../../src/native/platform')

const RESUME: Resume = {
  id: '88888888-8888-4888-8888-888888888888',
  fileId: '99999999-9999-4999-8999-999999999999',
  originalName: 'cv.pdf',
  size: 48213,
  isCurrent: true,
  createdAt: '2026-12-20T15:30:00.000Z',
}

const { toasts, dismiss } = useToast()

beforeEach(() => {
  vi.resetAllMocks()
  // The view updates its lists in place, so each test needs its own copy.
  vi.mocked(getOwnProfile).mockResolvedValue(structuredClone(PROFILE))
  vi.mocked(getResumes).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.restoreAllMocks()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('ficha del candidato', () => {
  it('mientras carga muestra el aviso de carga', async () => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)

    const { main } = await mountProfile()
    expect(main.get('[role="status"]').text()).toBe('Cargando tu perfil')
    expect(main.find('form').exists()).toBe(false)

    answer.resolve(PROFILE)
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.text()).toContain('Rocío Paredes')
  })

  it('muestra los datos guardados y el correo de la cuenta, sin aviso de ejemplo', async () => {
    const { main, value } = await mountProfile()

    expect(main.get('h1').text()).toBe('Tu perfil')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.text()).toContain('Técnica en refrigeración')
    expect(main.text()).toContain('Reparo cámaras de frío desde 2019.')
    expect(value('Correo')).toBe('rocio@example.com')
    expect(value('Teléfono')).toBe('+56 9 0000 0000')
    expect(value('Ubicación')).toBe("San Fernando, O'Higgins, Chile")
    expect(value('Área de interés')).toBe('Operaciones y producción')
    expect(main.findAll('ul[aria-label="Habilidades"] li').map((li) => li.text())).toEqual([
      'Soldadura',
      'Lectura de planos',
    ])
    expect(main.find('[role="note"]').exists()).toBe(false)
  })

  it('con el mínimo completo y sin CV, dice que solo falta el CV', async () => {
    const { main } = await mountProfile()

    expect(main.text()).toContain('Para postular solo te falta subir tu CV.')
    expect(main.text()).not.toContain('te falta completar')
    expect(main.text()).not.toContain('Tienes todo')
  })

  it('con el mínimo y un CV, dice que está todo', async () => {
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    const { main } = await mountProfile()

    expect(main.text()).toContain('Tienes todo para postular.')
    expect(main.text()).not.toContain('te falta')
  })

  it('sin el mínimo nombra solo lo que falta', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({
      ...PROFILE,
      phone: null,
      country: ' ',
      region: null,
      bio: null,
      profession: null,
    })

    const { main, value } = await mountProfile()

    expect(main.text()).toContain('Para postular te falta completar: Teléfono, País y Profesión.')
    expect(main.text()).toContain('También te falta subir tu CV.')
    expect(main.text()).not.toContain('Tienes todo')
    expect(value('Teléfono')).toBe('Sin completar')
  })

  it('sin el mínimo pero con CV, no lo pide', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, phone: null })
    vi.mocked(getResumes).mockResolvedValue([RESUME])

    const { main } = await mountProfile()

    expect(main.text()).toContain('Para postular te falta completar: Teléfono.')
    expect(main.text()).not.toContain('subir tu CV')
  })

  it('si no se puede cargar, avisa y deja reintentar', async () => {
    vi.mocked(getOwnProfile).mockRejectedValueOnce(OFFLINE)

    const { main, click } = await mountProfile()
    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')
    expect(main.find('form').exists()).toBe(false)

    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
  })
})

describe('seguir con la postulación', () => {
  const OFFER_ID = '00000000-0000-4000-8000-000000000001'
  const LINK = 'Seguir con tu postulación'
  const links = ({ main }: Awaited<ReturnType<typeof mountProfile>>) =>
    main.findAll('a').filter((link) => link.text() === LINK)
  const open = (value: string) => mountProfile(`/candidato/perfil?postular=${value}`)

  it('con todo completo lleva de vuelta a la oferta', async () => {
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    const screen = await open(OFFER_ID)

    expect(links(screen).map((link) => link.attributes('href'))).toEqual([
      `/candidato/ofertas/${OFFER_ID}/postular`,
    ])
  })

  it('aparece recién al completar lo que faltaba, y no mientras se edita', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, phone: null })
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const screen = await open(OFFER_ID)
    expect(links(screen)).toHaveLength(0)

    await screen.click('Editar perfil')
    expect(links(screen)).toHaveLength(0)
    await screen.submit()
    expect(links(screen)).toHaveLength(1)
  })

  it('no aparece sin CV ni mientras no se sabe si lo hay', async () => {
    expect(links(await open(OFFER_ID))).toHaveLength(0)

    vi.mocked(getResumes).mockReturnValue(deferred<Resume[]>().promise)
    expect(links(await open(OFFER_ID))).toHaveLength(0)
  })

  it.each(['', 'abc', '../matches', `${OFFER_ID}&postular=${OFFER_ID}`])(
    'ignora «?postular=%s»',
    async (value) => {
      vi.mocked(getResumes).mockResolvedValue([RESUME])
      const screen = await open(value)

      expect(links(screen)).toHaveLength(0)
      expect(screen.main.text()).toContain('Tienes todo para postular.')
    },
  )
})

describe('Cerrar sesión', () => {
  it('está junto al título mientras carga, con error, en la ficha y al editar', async () => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)
    const { main, click } = await mountProfile()
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(main.find('[role="alert"]').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    await click('Reintentar')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    await click('Editar perfil')
    expect(main.find('form').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })

  it('está junto al título de quien todavía no tiene perfil', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)

    const { main } = await mountProfile()

    expect(main.find('form').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })
})

describe('completar el perfil por primera vez', () => {
  beforeEach(() => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
  })

  it('una cuenta nueva ve el formulario vacío, sin Cancelar ni experiencia', async () => {
    const { main, button, field } = await mountProfile()

    expect(main.find('[role="alert"]').exists()).toBe(false)
    for (const label of [
      'Nombre *',
      'Apellido *',
      'Teléfono',
      'Ciudad',
      'Región',
      'País',
      'Comuna',
      'Profesión',
      'Área de interés',
      'Habilidades',
      'Sobre ti',
    ]) {
      expect(field(label).element.value, label).toBe('')
    }
    expect(button('Cancelar')).toBeUndefined()
    expect(button('Editar perfil')).toBeUndefined()
    expect(button('Agregar experiencia')).toBeUndefined()
  })

  it('guarda todos los campos, limpia las habilidades y muestra la ficha', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, experiences: [], educations: [] })
    const { main, button, field, submit } = await mountProfile()

    await field('Nombre *').setValue(' Rocío ')
    await field('Apellido *').setValue('Paredes')
    await field('Teléfono').setValue('+56 9 0000 0000')
    await field('Ciudad').setValue('San Fernando')
    await field('País').setValue('Chile')
    await field('Comuna').setValue('06301')
    await field('Profesión').setValue('Técnica en refrigeración')
    await field('Área de interés').setValue('Operaciones y producción')
    await field('Habilidades').setValue(' Soldadura, , Lectura de planos,soldadura, ')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Rocío',
      lastName: 'Paredes',
      phone: '+56 9 0000 0000',
      city: 'San Fernando',
      region: null,
      country: 'Chile',
      comunaCode: '06301',
      profession: 'Técnica en refrigeración',
      areaOfInterest: 'Operaciones y producción',
      skills: ['Soldadura', 'Lectura de planos'],
      bio: null,
    })
    expect(main.find('form').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.text()).toContain('Aún no agregas experiencia.')
    expect(main.text()).toContain('Aún no agregas formación.')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos tu perfil.' }])
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
  })

  it('con datos inválidos no llama a la API y lleva el foco al primer error', async () => {
    const { field, description, submit } = await mountProfile()

    await field('Apellido *').setValue('Paredes')
    await field('Teléfono').setValue('123')
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Nombre *')).toBe('Este campo es obligatorio.')
    expect(description('Teléfono')).toContain('Escribe un teléfono válido')
    expect(document.activeElement).toBe(field('Nombre *').element)
  })

  it.each([
    ['una demasiado larga', `Soldadura, ${'a'.repeat(41)}`, 'Usa hasta 40 caracteres.'],
    [
      'más de veinte',
      Array.from({ length: 21 }, (_, i) => `h${i}`).join(','),
      'Agrega hasta 20 habilidades.',
    ],
  ])('el error de las habilidades se ve en su campo: %s', async (_case, skills, message) => {
    const { field, description, submit } = await mountProfile()

    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')
    await field('Habilidades').setValue(skills)
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Habilidades')).toContain(message)
    expect(document.activeElement).toBe(field('Habilidades').element)
  })

  it('si la API falla, muestra el mensaje, conserva lo escrito y deja reintentar', async () => {
    vi.mocked(saveOwnProfile).mockRejectedValueOnce(OFFLINE).mockResolvedValueOnce(PROFILE)
    const { main, button, field, submit } = await mountProfile()

    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')
    await field('Sobre ti').setValue('Reparo cámaras de frío.')
    await submit()

    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
    expect(field('Sobre ti').element.value).toBe('Reparo cámaras de frío.')
    expect(document.activeElement).toBe(button('Guardar perfil')!.element)
    expect(toasts.value).toEqual([])

    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
  })

  it('enviar dos veces seguidas guarda una sola vez', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(deferred<CandidateProfile>().promise)
    const { main, field } = await mountProfile()
    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')

    const form = main.get('form')
    await Promise.all([form.trigger('submit'), form.trigger('submit')])

    expect(saveOwnProfile).toHaveBeenCalledTimes(1)
  })
})

describe('editar el perfil', () => {
  it('parte de lo guardado, toma el foco y manda también lo que no cambió', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, city: 'Rancagua' })
    const { main, button, click, field, value, submit } = await mountProfile()

    await click('Editar perfil')
    expect(main.find('dl').exists()).toBe(false)
    expect(document.activeElement).toBe(field('Nombre *').element)
    expect(field('Habilidades').element.value).toBe('Soldadura, Lectura de planos')
    await field('Ciudad').setValue('Rancagua')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Rocío',
      lastName: 'Paredes',
      phone: '+56 9 0000 0000',
      city: 'Rancagua',
      region: "O'Higgins",
      country: 'Chile',
      comunaCode: '06301',
      profession: 'Técnica en refrigeración',
      areaOfInterest: 'Operaciones y producción',
      skills: ['Soldadura', 'Lectura de planos'],
      bio: 'Reparo cámaras de frío desde 2019.',
    })
    expect(value('Ubicación')).toBe("Rancagua, O'Higgins, Chile")
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
  })

  it('Cancelar vuelve a la ficha y descarta los cambios', async () => {
    const { main, button, click, field } = await mountProfile()

    await click('Editar perfil')
    await field('Nombre *').setValue('Otra')
    await click('Cancelar')

    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
    expect(saveOwnProfile).not.toHaveBeenCalled()
    await click('Editar perfil')
    expect(field('Nombre *').element.value).toBe('Rocío')
  })

  it('la comuna dice para qué es, va en orden alfabético y se puede quitar', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, description, submit } = await mountProfile()

    await click('Editar perfil')
    expect(field('Comuna').element.value).toBe('06301')
    expect(description('Comuna')).toBe(
      'Para filtrar ofertas por distancia. Las empresas no la ven.',
    )
    const names = field('Comuna')
      .findAll('option:not([disabled])')
      .map((option) => option.text())
    expect(names).toHaveLength(347)
    expect(names.slice(0, 2)).toEqual(['Sin especificar', 'Algarrobo, Valparaíso'])
    expect(names).toContain("Rancagua, O'Higgins")
    // Ñ after N, and an accent does not send a name to the end.
    expect(names.indexOf('Ñuñoa, Metropolitana')).toBeLessThan(names.indexOf("Olivar, O'Higgins"))
    expect(names.at(-1)).toBe('Zapallar, Valparaíso')

    await field('Comuna').setValue('')
    await submit()
    expect(vi.mocked(saveOwnProfile).mock.calls[0]![0].comunaCode).toBeNull()
  })

  it('ofrece las categorías de la lista y deja quitar la elegida', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, submit } = await mountProfile()

    await click('Editar perfil')
    const options = field('Área de interés').findAll('option:not([disabled])')
    expect(options.map((option) => option.text())).toEqual(['Sin especificar', ...JOB_CATEGORIES])
    await field('Área de interés').setValue('')
    await submit()

    expect(vi.mocked(saveOwnProfile).mock.calls[0]![0].areaOfInterest).toBeNull()
  })

  it('un área que ya no está en la lista se avisa y no impide guardar', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, areaOfInterest: 'Tecnología' })
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, description, value, submit } = await mountProfile()
    expect(value('Área de interés')).toBe('Tecnología')

    await click('Editar perfil')
    expect(field('Área de interés').element.value).toBe('')
    expect(description('Área de interés')).toBe(
      'Tenías «Tecnología», que ya no está en la lista. Elige otra.',
    )
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledTimes(1)
  })
})

describe('el botón Atrás de Android mientras se edita', () => {
  const pressBack = async () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    document.dispatchEvent(event)
    await flushPromises()
    // If nobody cancels it, native/start.ts goes to the previous page.
    return event.defaultPrevented ? 'se queda' : 'sale'
  }
  const answer = (discard: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(discard)

  beforeEach(() => {
    vi.mocked(isNative).mockReturnValue(true)
  })

  it('sin cambios vuelve a la ficha sin preguntar, y desde ahí sale', async () => {
    const confirm = answer(false)
    const { main, click } = await mountProfile()
    await click('Editar perfil')

    expect(await pressBack()).toBe('se queda')
    expect(main.find('form').exists()).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(await pressBack()).toBe('sale')
  })

  it('con cambios pregunta antes de perderlos', async () => {
    const confirm = answer(false)
    const { main, click, field } = await mountProfile()
    await click('Editar perfil')
    await field('Nombre *').setValue('Otra')

    expect(await pressBack()).toBe('se queda')
    expect(confirm).toHaveBeenCalledWith('¿Descartar lo que escribiste?')
    expect(field('Nombre *').element.value).toBe('Otra')

    confirm.mockReturnValue(true)
    expect(await pressBack()).toBe('se queda')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
  })

  it('mientras guarda no hace nada', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(new Promise(() => {}))
    const { main, click, submit } = await mountProfile()
    await click('Editar perfil')
    await submit()

    expect(await pressBack()).toBe('se queda')
    expect(main.find('form').exists()).toBe(true)
  })

  it('en el primer perfil no hay ficha detrás: sale, y pregunta si ya escribió', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
    const confirm = answer(false)
    const { field } = await mountProfile()
    expect(await pressBack()).toBe('sale')

    await field('Nombre *').setValue('Rocío')
    expect(await pressBack()).toBe('se queda')
    confirm.mockReturnValue(true)
    expect(await pressBack()).toBe('sale')
  })

  it('en el navegador Escape no cierra el formulario', async () => {
    vi.mocked(isNative).mockReturnValue(false)
    const { main, click } = await mountProfile()
    await click('Editar perfil')
    expect(await pressBack()).toBe('sale')
    expect(main.find('form').exists()).toBe(true)
  })
})
