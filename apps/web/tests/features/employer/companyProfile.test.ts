import { EmployerProfileSchema, type EmployerProfile } from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { logout } from '../../../src/api/auth'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import {
  getOwnProfile,
  removeCompanyImage,
  saveOwnProfile,
} from '../../../src/api/employer/profile'
import { useToast } from '../../../src/composables/useToast'
import { useUpload } from '../../../src/composables/useUpload'
import { deferred } from '../../deferred'
import { filePicker } from './filePicker'
import { mountEmployer } from './mountEmployer'

vi.mock('../../../src/api/auth')
vi.mock('../../../src/api/employer/profile')
vi.mock('../../../src/composables/useUpload')

const PROFILE: EmployerProfile = {
  id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
  companyName: 'Panadería Tres Hornos',
  description: 'Pan de masa madre para cafeterías y almacenes.',
  city: 'San Fernando',
  country: 'Chile',
  website: 'https://treshornos.example',
  logoFileId: null,
  imageFileId: null,
  imageShape: null,
  contactEmail: 'personas@treshornos.example',
  phone: '+56 9 0000 0000',
}

// What the API answers until the company saves its profile for the first time (D-022).
const NO_PROFILE = new ApiRequestError(404, 'NOT_FOUND', 'Completa el perfil de tu empresa.')

const { toasts, dismiss } = useToast()

async function mountProfile() {
  const { wrapper, router } = await mountEmployer('/empresa/perfil')
  const main = wrapper.get('main')
  const button = (text: string) => main.findAll('button').find((b) => b.text() === text)!
  const field = (label: string) => {
    const id = main
      .findAll('label')
      .find((l) => l.text() === label)
      ?.attributes('for')
    if (!id) throw new Error(`No hay un campo «${label}»`)
    return main.get<HTMLInputElement>(`[id="${id}"]`)
  }
  return {
    main,
    router,
    button,
    field,
    // What a screen reader reads after the name of the field: first its error, then its hint.
    description: (label: string) =>
      field(label)
        .attributes('aria-describedby')
        ?.split(' ')
        .map((id) => main.get(`[id="${id}"]`).text())
        .join(' '),
    // The value next to a label in the read-only view.
    value: (label: string) =>
      main
        .findAll('dt')
        .find((dt) => dt.text() === label)
        ?.element.parentElement?.querySelector('dd')
        ?.textContent?.trim(),
    // The form comes with the profile, which is asked for again.
    edit: async () => {
      await button('Editar perfil').trigger('click')
      await flushPromises()
    },
    submit: async () => {
      await main.get('form').trigger('submit')
      await flushPromises()
    },
  }
}

const upload = vi.fn()
const progress = ref(0)
const uploading = ref(false)
const uploadError = ref<string | null>(null)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getOwnProfile).mockResolvedValue(PROFILE)
  progress.value = 0
  uploading.value = false
  uploadError.value = null
  vi.mocked(useUpload).mockReturnValue({ upload, progress, uploading, error: uploadError })
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const toast of toasts.value) dismiss(toast.id)
  // What a test leaves on its way does not belong to the next one.
  startNewSession()
})

describe('ficha de la empresa', () => {
  it('mientras carga muestra el aviso de carga', async () => {
    const answer = deferred<EmployerProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)

    const { main } = await mountProfile()
    expect(main.find('[role="status"]').exists()).toBe(true)
    expect(main.find('form').exists()).toBe(false)

    answer.resolve(PROFILE)
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.text()).toContain('Panadería Tres Hornos')
  })

  it('muestra los datos de la empresa y avisa que el contacto es privado', async () => {
    const { main, value } = await mountProfile()

    expect(main.get('h1').text()).toBe('Tu empresa')
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
    expect(main.text()).toContain('San Fernando, Chile')
    expect(main.text()).toContain('Pan de masa madre para cafeterías y almacenes.')
    const website = main.get('a')
    expect(website.text()).toBe('https://treshornos.example')
    expect(website.attributes()).toMatchObject({
      href: 'https://treshornos.example',
      rel: 'noopener noreferrer',
    })
    expect(value('Correo de contacto')).toBe('personas@treshornos.example')
    expect(value('Teléfono')).toBe('+56 9 0000 0000')
    expect(main.text()).toContain('solo los ven las personas con las que haces Match')
  })

  it('lo que falta se lee "Sin completar"', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, contactEmail: null, phone: null })

    const { value } = await mountProfile()

    expect(value('Correo de contacto')).toBe('Sin completar')
    expect(value('Teléfono')).toBe('Sin completar')
    expect(value('Sitio web')).toBe('https://treshornos.example')
  })

  it('con solo el nombre, dice qué falta y no deja un enlace vacío', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({
      ...PROFILE,
      description: null,
      city: null,
      country: null,
      website: null,
    })

    const { main, value } = await mountProfile()

    expect(value('Sitio web')).toBe('Sin completar')
    expect(main.find('a').exists()).toBe(false)
    expect(main.text()).toContain('Ciudad y país sin completar')
    expect(main.text()).toContain('Descripción sin completar')
  })

  it('si no se puede cargar, avisa y deja reintentar', async () => {
    vi.mocked(getOwnProfile).mockRejectedValueOnce(
      new ApiRequestError(500, 'INTERNAL', 'Ocurrió un error inesperado. Inténtalo más tarde.'),
    )

    const { main, button } = await mountProfile()
    expect(main.get('[role="alert"]').text()).toContain('Inténtalo más tarde.')
    expect(main.find('form').exists()).toBe(false)

    await button('Reintentar').trigger('click')
    await flushPromises()
    expect(getOwnProfile).toHaveBeenCalledTimes(2)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
  })
})

describe('imagen de la empresa', () => {
  const IMAGE_ID = '3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52'
  const NAME = 'Panadería Tres Hornos'
  const PLACE = 'San Fernando, Chile'

  it.each([
    ['horizontal', 'WIDE', [NAME, PLACE, 'Cambiar imagen', 'Subir logo']],
    // The place and the link go beside the image.
    ['cuadrada', 'SQUARE', [PLACE, 'Cambiar imagen', NAME, 'Subir logo']],
  ] as const)('%s: va arriba y lo demás sigue en su orden', async (_case, imageShape, order) => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, imageFileId: IMAGE_ID, imageShape })

    const { main } = await mountProfile()

    const image = main.get('img')
    expect(image.attributes('src')).toMatch(new RegExp(`/api/v1/files/${IMAGE_ID}$`))
    expect(image.attributes('alt')).toBe('Imagen de Panadería Tres Hornos')
    expect(main.get('h2').element.compareDocumentPosition(image.element)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    )
    const places = order.map((text) => main.text().indexOf(text))
    expect(places).not.toContain(-1)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
    expect(main.text().split(PLACE)).toHaveLength(2)
  })

  it('sin imagen, la tarjeta de siempre', async () => {
    const { main } = await mountProfile()

    expect(main.find('img').exists()).toBe(false)
    expect(main.text()).toMatch(
      /Panadería Tres Hornos\s*San Fernando, Chile\s*Agregar imagen\s*Subir logo/,
    )
  })
})

describe('Cerrar sesión', () => {
  it('está junto al título mientras carga, con error y en la ficha', async () => {
    const answer = deferred<EmployerProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)
    const { main, button } = await mountProfile()
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    answer.reject(new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.'))
    await flushPromises()
    expect(main.get('[role="alert"]').text()).toContain('Reintentar')
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    await button('Reintentar').trigger('click')
    await flushPromises()
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })

  it('está junto al título sin perfil y al editar', async () => {
    vi.mocked(getOwnProfile).mockRejectedValueOnce(NO_PROFILE)
    const empty = await mountProfile()
    expect(empty.main.find('form').exists()).toBe(true)
    expect(empty.main.get('header button').text()).toBe('Cerrar sesión')

    const { main, edit } = await mountProfile()
    await edit()
    expect(main.find('form').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })
})

describe('completar el perfil por primera vez', () => {
  beforeEach(() => {
    vi.mocked(getOwnProfile).mockRejectedValue(NO_PROFILE)
  })

  it('una empresa nueva ve el formulario vacío, sin Cancelar', async () => {
    const { main, button, field } = await mountProfile()

    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.text()).toContain('Cuéntales quiénes son a las personas que buscan trabajo.')
    expect(main.text()).toContain('Al guardar podrás subir tu logo y una imagen.')
    for (const label of [
      'Nombre de la empresa *',
      'Descripción',
      'Ciudad',
      'País',
      'Sitio web',
      'Correo de contacto',
      'Teléfono',
    ]) {
      expect(field(label).element.value, label).toBe('')
    }
    expect(main.text()).toContain('solo los ven las personas con las que haces Match')
    expect(button('Cancelar')).toBeUndefined()
    expect(button('Editar perfil')).toBeUndefined()
  })

  it('guarda los siete campos y muestra la ficha', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({
      ...PROFILE,
      description: null,
      phone: null,
      website: null,
    })
    const { main, button, field, value, submit } = await mountProfile()

    await field('Nombre de la empresa *').setValue(' Panadería Tres Hornos ')
    await field('Ciudad').setValue('San Fernando')
    await field('País').setValue('Chile')
    await field('Correo de contacto').setValue('Personas@TresHornos.example')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      companyName: 'Panadería Tres Hornos',
      description: null,
      city: 'San Fernando',
      country: 'Chile',
      contactEmail: 'personas@treshornos.example',
      phone: null,
      website: null,
    })
    expect(main.find('form').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
    expect(value('Teléfono')).toBe('Sin completar')
    expect(toasts.value).toMatchObject([
      { kind: 'success', message: 'Guardamos el perfil de tu empresa.' },
    ])
    expect(document.activeElement).toBe(button('Editar perfil').element)
  })

  it('con datos inválidos no llama a la API y lleva el foco al primer error', async () => {
    const { field, description, submit } = await mountProfile()

    await field('Sitio web').setValue('treshornos.example')
    await field('Teléfono').setValue('123')
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Nombre de la empresa *')).toBe('Este campo es obligatorio.')
    expect(description('Sitio web')).toBe('Escribe la dirección completa, con https://')
    expect(description('Teléfono')).toBe('Escribe un teléfono válido, por ejemplo +56 9 1234 5678.')
    expect(document.activeElement).toBe(field('Nombre de la empresa *').element)
  })

  it('un correo inválido se explica en español', async () => {
    const { field, description, submit } = await mountProfile()

    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await field('Correo de contacto').setValue('personas@')
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Correo de contacto')).toBe('Ingresa un correo válido.')
    expect(document.activeElement).toBe(field('Correo de contacto').element)
  })

  it('sin correo ni teléfono no guarda, y lo dice en el correo', async () => {
    const { field, description, submit } = await mountProfile()

    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await field('Correo de contacto').setValue(' ')
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Correo de contacto')).toBe(
      'Deja un correo o un teléfono, para que puedan contactarte.',
    )
    expect(field('Teléfono').attributes('aria-invalid')).toBeUndefined()
    expect(document.activeElement).toBe(field('Correo de contacto').element)
  })

  it('con el teléfono basta', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, contactEmail: null })
    const { main, field, submit } = await mountProfile()

    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await submit()
    await field('Teléfono').setValue('+56 9 0000 0000')
    await submit()

    expect(vi.mocked(saveOwnProfile).mock.calls).toMatchObject([
      [{ contactEmail: null, phone: '+56 9 0000 0000' }],
    ])
    expect(main.find('form').exists()).toBe(false)
  })

  it('si la API falla, muestra el mensaje y conserva lo escrito', async () => {
    vi.mocked(saveOwnProfile).mockRejectedValueOnce(
      new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.'),
    )
    const { main, field, submit } = await mountProfile()

    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await field('Descripción').setValue('Pan de masa madre.')
    await field('Teléfono').setValue('+56 9 0000 0000')
    await submit()

    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
    expect(field('Nombre de la empresa *').element.value).toBe('Panadería Tres Hornos')
    expect(field('Descripción').element.value).toBe('Pan de masa madre.')
    expect(toasts.value).toEqual([])

    vi.mocked(saveOwnProfile).mockResolvedValueOnce(PROFILE)
    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
  })

  it('al reintentar se va el aviso anterior', async () => {
    vi.mocked(saveOwnProfile)
      .mockRejectedValueOnce(new ApiRequestError(0, 'INTERNAL', 'Sin conexión.'))
      .mockReturnValueOnce(deferred<EmployerProfile>().promise)
    const { main, field, submit } = await mountProfile()
    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await field('Teléfono').setValue('+56 9 0000 0000')

    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(true)
    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(false)
  })

  it('un doble clic en Guardar envía una sola vez', async () => {
    const answer = deferred<EmployerProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const { button, field } = await mountProfile()
    await field('Nombre de la empresa *').setValue('Panadería Tres Hornos')
    await field('Teléfono').setValue('+56 9 0000 0000')

    const save = button('Guardar perfil').element
    for (const detail of [1, 2]) {
      save.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
      await nextTick()
    }

    expect(saveOwnProfile).toHaveBeenCalledTimes(1)
  })
})

describe('editar el perfil', () => {
  it('el formulario reemplaza a la ficha, parte de lo guardado y toma el foco', async () => {
    const { main, field, edit } = await mountProfile()
    expect(main.get('dl').isVisible()).toBe(true)

    await edit()

    expect(main.get('dl').isVisible()).toBe(false)
    expect(field('Nombre de la empresa *').element.value).toBe('Panadería Tres Hornos')
    expect(field('Descripción').element.value).toBe(
      'Pan de masa madre para cafeterías y almacenes.',
    )
    expect(field('Ciudad').element.value).toBe('San Fernando')
    expect(field('País').element.value).toBe('Chile')
    expect(field('Sitio web').element.value).toBe('https://treshornos.example')
    expect(field('Correo de contacto').element.value).toBe('personas@treshornos.example')
    expect(field('Teléfono').element.value).toBe('+56 9 0000 0000')
    expect(document.activeElement).toBe(field('Nombre de la empresa *').element)
  })

  it('al guardar manda también lo que no cambió y muestra lo que responde la API', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, phone: '+56 9 1111 1111' })
    const { main, button, field, value, edit, submit } = await mountProfile()

    await edit()
    await field('Teléfono').setValue('+56 9 1111 1111')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      companyName: 'Panadería Tres Hornos',
      description: 'Pan de masa madre para cafeterías y almacenes.',
      city: 'San Fernando',
      country: 'Chile',
      website: 'https://treshornos.example',
      contactEmail: 'personas@treshornos.example',
      phone: '+56 9 1111 1111',
    })
    expect(main.find('form').exists()).toBe(false)
    expect(value('Teléfono')).toBe('+56 9 1111 1111')
    expect(document.activeElement).toBe(button('Editar perfil').element)
  })

  it('Cancelar vuelve a la ficha y descarta los cambios', async () => {
    const { main, button, field, edit } = await mountProfile()

    await edit()
    await field('Nombre de la empresa *').setValue('Otro nombre')
    await button('Cancelar').trigger('click')
    await flushPromises()

    expect(main.find('form').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Panadería Tres Hornos')
    expect(document.activeElement).toBe(button('Editar perfil').element)
    expect(saveOwnProfile).not.toHaveBeenCalled()

    await edit()
    expect(field('Nombre de la empresa *').element.value).toBe('Panadería Tres Hornos')
  })

  it('mientras guarda no se puede cancelar', async () => {
    const answer = deferred<EmployerProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const { main, button, edit } = await mountProfile()

    await edit()
    await main.get('form').trigger('submit')
    expect(button('Cancelar').attributes('disabled')).toBeDefined()

    answer.reject(new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.'))
    await flushPromises()
    expect(button('Cancelar').attributes('disabled')).toBeUndefined()
  })
})

describe('logo', () => {
  const LOGO_ID = '7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31'
  const NEW_LOGO_ID = 'c94f2a17-6d3b-4e08-b5a1-0f7e8d2c6b93'
  const PNG = new File(['png'], 'logo.png', { type: 'image/png' })

  async function mountLogo(profile: EmployerProfile = PROFILE) {
    vi.mocked(getOwnProfile).mockResolvedValue(profile)
    const mounted = await mountProfile()
    const { input, label, choose } = filePicker(mounted.main, /logo/)
    return { ...mounted, input, control: label, choose }
  }

  // The real one leaves the reason in `error` and rejects with it.
  function rejectUpload() {
    upload.mockImplementationOnce(async () => {
      uploadError.value = 'Ese tipo de archivo no está permitido.'
      throw new ApiRequestError(415, 'UNSUPPORTED_FILE_TYPE', uploadError.value)
    })
  }

  it('sin logo no muestra ninguna imagen y ofrece subir uno', async () => {
    const { main, input, control } = await mountLogo()

    expect(main.find('img').exists()).toBe(false)
    expect(control()).toBe('Subir logo')
    expect(input.attributes('accept')).toBe('image/png,image/jpeg,image/webp')
  })

  it('con logo muestra la imagen de la API y ofrece cambiarlo', async () => {
    const { main, control } = await mountLogo({ ...PROFILE, logoFileId: LOGO_ID })

    const image = main.get('img')
    expect(image.attributes('src')).toMatch(new RegExp(`/api/v1/files/${LOGO_ID}$`))
    expect(image.attributes('alt')).toBe('Logo de Panadería Tres Hornos')
    expect(control()).toBe('Cambiar logo')
  })

  it('al subirlo muestra el nuevo', async () => {
    upload.mockResolvedValue({ ...PROFILE, logoFileId: NEW_LOGO_ID })
    const { main, control, choose } = await mountLogo()

    await choose(PNG)

    expect(upload).toHaveBeenCalledExactlyOnceWith('/employers/me/logo', PNG, {
      schema: EmployerProfileSchema,
    })
    expect(main.get('img').attributes('src')).toContain(NEW_LOGO_ID)
    expect(control()).toBe('Cambiar logo')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Actualizaste el logo.' }])
  })

  it('si lo rechaza, dice por qué y deja el anterior', async () => {
    rejectUpload()
    const { main, control, choose } = await mountLogo({ ...PROFILE, logoFileId: LOGO_ID })

    await choose(PNG)

    expect(main.get('[role="alert"]').text()).toBe('Ese tipo de archivo no está permitido.')
    expect(main.get('img').attributes('src')).toContain(LOGO_ID)
    expect(control()).toBe('Cambiar logo')
    expect(toasts.value).toEqual([])
  })

  it('se puede elegir otra vez el mismo archivo después de un error', async () => {
    rejectUpload()
    const { choose } = await mountLogo()

    await choose(PNG)
    await choose(PNG)

    expect(upload).toHaveBeenCalledTimes(2)
  })

  it('mientras sube dice cuánto lleva, lo anuncia y no acepta otro archivo', async () => {
    const { main, input, control } = await mountLogo()
    const openDialog = () => {
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      input.element.dispatchEvent(click)
      return !click.defaultPrevented
    }
    expect(openDialog()).toBe(true)
    expect(main.get('[aria-live]').text()).toBe('')

    uploading.value = true
    progress.value = 45
    await nextTick()

    expect(control()).toBe('Subiendo, 45 %')
    expect(main.get('[aria-live]').text()).toBe('Subiendo el logo.')
    expect(openDialog()).toBe(false)
    // Disabling it would send the keyboard focus back to the start of the page.
    expect(input.attributes('disabled')).toBeUndefined()
  })

  it('si termina de subir mientras editas, la ficha vuelve con el nuevo', async () => {
    const answer = deferred<EmployerProfile>()
    upload.mockReturnValue(answer.promise)
    const { main, button, field, choose, edit } = await mountLogo()

    await choose(PNG)
    await edit()
    await field('Ciudad').setValue('Rancagua')
    answer.resolve({ ...PROFILE, logoFileId: NEW_LOGO_ID })
    await flushPromises()
    expect(field('Ciudad').element.value).toBe('Rancagua')

    await button('Cancelar').trigger('click')
    await flushPromises()
    expect(main.get('img').attributes('src')).toContain(NEW_LOGO_ID)
  })

  it('si falla mientras editas, avisa ahí y la ficha guarda el motivo', async () => {
    const answer = deferred<EmployerProfile>()
    upload.mockReturnValue(answer.promise)
    const { main, button, choose, edit } = await mountLogo()

    await choose(PNG)
    await edit()
    uploadError.value = 'No pudimos conectar con el servidor.'
    answer.reject(new ApiRequestError(0, 'INTERNAL', uploadError.value))
    await flushPromises()
    expect(toasts.value).toMatchObject([
      { kind: 'error', message: 'No pudimos actualizar el logo.' },
    ])

    await button('Cancelar').trigger('click')
    await flushPromises()
    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
  })
})

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')

// Each thing this screen saves, up to the request that is on its way.
const SAVES = {
  'el perfil': async (screen: Screen, answer: Promise<EmployerProfile>) => {
    vi.mocked(saveOwnProfile).mockReturnValue(answer)
    await screen.edit()
    await screen.field('Teléfono').setValue('+56 9 1111 1111')
    await screen.submit()
  },
  'el logo': async ({ main }: Screen, answer: Promise<EmployerProfile>) => {
    upload.mockReturnValue(answer)
    uploadError.value = 'No pudimos conectar con el servidor.'
    await filePicker(main, /logo/).choose(new File(['png'], 'logo.png', { type: 'image/png' }))
  },
  'la imagen': async ({ button }: Screen, answer: Promise<EmployerProfile>) => {
    vi.mocked(removeCompanyImage).mockReturnValue(answer)
    await button('Cambiar imagen').trigger('click')
    await button('Quitar').trigger('click')
    await flushPromises()
  },
}
type Screen = Awaited<ReturnType<typeof mountProfile>>

const WITH_IMAGE: EmployerProfile = {
  ...PROFILE,
  imageFileId: '3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52',
  imageShape: 'WIDE',
}

async function leaveWhileSaving(what: keyof typeof SAVES) {
  const answer = deferred<EmployerProfile>()
  vi.mocked(getOwnProfile).mockResolvedValue(WITH_IMAGE)
  const screen = await mountProfile()
  await SAVES[what](screen, answer.promise)
  await screen.router.push('/empresa/matches')
  await flushPromises()
  return answer
}

describe('lo que se estaba guardando al cambiar de pantalla', () => {
  it.each([
    ['el perfil', 'No sabemos si se guardó el perfil de tu empresa.'],
    ['el logo', 'No sabemos si se guardó el logo.'],
    ['la imagen', 'No sabemos si se quitó la imagen.'],
  ] as const)('si %s se queda sin respuesta, avisa en la otra', async (what, lead) => {
    const answer = await leaveWhileSaving(what)

    answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toMatchObject([
      { kind: 'error', message: `${lead} No pudimos conectar con el servidor.` },
    ])
  })

  it.each([
    ['el perfil', 'guardado'],
    ['el perfil', 'fallido'],
    ['el logo', 'guardado'],
    ['el logo', 'fallido'],
    ['la imagen', 'guardado'],
    ['la imagen', 'fallido'],
  ] as const)('si entretanto entra otra cuenta, %s %s no avisa ahí', async (what, end) => {
    const answer = await leaveWhileSaving(what)

    startNewSession()
    if (end === 'guardado') answer.resolve(PROFILE)
    else answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toEqual([])
  })
})

describe('editar sin deshacer lo guardado', () => {
  it('parte de lo último guardado, aunque haya sido en otra pestaña', async () => {
    const { edit, field } = await mountProfile()
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, phone: '+56 9 2222 2222' })

    await edit()

    expect(field('Teléfono').element.value).toBe('+56 9 2222 2222')
  })

  it('mientras se pide, la ficha sigue a la vista y el formulario toma el foco al llegar', async () => {
    const answer = deferred<EmployerProfile>()
    const { main, edit, field } = await mountProfile()
    vi.mocked(getOwnProfile).mockReturnValue(answer.promise)

    await edit()

    expect(main.find('form').exists()).toBe(false)
    const pressed = main.get('[data-edit-profile]')
    expect(pressed.isVisible()).toBe(true)
    expect(pressed.attributes('aria-busy')).toBe('true')

    answer.resolve(PROFILE)
    await flushPromises()
    expect(document.activeElement).toBe(field('Nombre de la empresa *').element)
  })

  it.each(['llega', 'falla'])(
    'si mientras se pide pasa a la imagen, el perfil que %s no la saca de ahí',
    async (end) => {
      const answer = deferred<EmployerProfile>()
      vi.mocked(getOwnProfile).mockResolvedValueOnce(WITH_IMAGE).mockReturnValueOnce(answer.promise)
      const { main, edit, button } = await mountProfile()
      await edit()
      await button('Cambiar imagen').trigger('click')

      if (end === 'llega') answer.resolve(WITH_IMAGE)
      else answer.reject(OFFLINE)
      await flushPromises()

      expect(main.get('h1').text()).toBe('Tu imagen')
      expect(toasts.value).toEqual([])
    },
  )

  it('si la sesión termina mientras se pide, no abre un formulario vacío ni avisa', async () => {
    const answer = deferred<EmployerProfile>()
    const { main, edit } = await mountProfile()
    vi.mocked(getOwnProfile).mockReturnValue(answer.promise)
    await edit()

    startNewSession()
    answer.reject(OFFLINE)
    await flushPromises()

    expect(main.find('form').exists()).toBe(false)
    expect(toasts.value).toEqual([])
  })

  it('si no se puede pedir, avisa y se queda en la ficha', async () => {
    const { main, edit, button } = await mountProfile()
    vi.mocked(getOwnProfile).mockRejectedValue(OFFLINE)

    await edit()

    expect(main.find('form').exists()).toBe(false)
    expect(document.activeElement).toBe(button('Editar perfil').element)
    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No pudimos abrir el perfil. No pudimos conectar con el servidor.',
      },
    ])
  })

  it('un logo que termina de subir mientras se pide el perfil no se pierde', async () => {
    const LOGO_ID = '7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31'
    const logo = deferred<EmployerProfile>()
    const answer = deferred<EmployerProfile>()
    upload.mockReturnValue(logo.promise)
    const { main, button } = await mountProfile()
    await filePicker(main, /logo/).choose(new File(['png'], 'logo.png', { type: 'image/png' }))
    vi.mocked(getOwnProfile).mockReturnValue(answer.promise)
    await button('Editar perfil').trigger('click')
    await flushPromises()

    logo.resolve({ ...PROFILE, logoFileId: LOGO_ID })
    await flushPromises()
    answer.resolve(PROFILE)
    await flushPromises()
    await button('Cancelar').trigger('click')
    await flushPromises()

    expect(main.get('img[alt^="Logo de"]').attributes('src')).toContain(LOGO_ID)
  })

  it('si se vuelve a Perfil mientras se guarda, muestra lo que quedó guardado', async () => {
    const answer = deferred<EmployerProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const { main, router, edit, field, submit } = await mountProfile()
    await edit()
    await field('Teléfono').setValue('+56 9 2222 2222')
    await submit()
    await router.push('/empresa/matches')
    await flushPromises()
    await router.push('/empresa/perfil')
    await flushPromises()

    const saved = { ...PROFILE, phone: '+56 9 2222 2222' }
    vi.mocked(getOwnProfile).mockResolvedValue(saved)
    answer.resolve(saved)
    await flushPromises()

    expect(main.text()).toContain('+56 9 2222 2222')
  })

  it('mientras guarda no deja escribir, porque eso no quedaría guardado', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(deferred<EmployerProfile>().promise)
    const { main, edit, submit } = await mountProfile()
    await edit()
    const writable = () =>
      main
        .findAll<HTMLInputElement>('form input, form textarea')
        .filter(({ element }) => !element.readOnly)
    expect(writable()).toHaveLength(7)

    await submit()

    expect(writable()).toHaveLength(0)
  })
})

describe('que el fallo se vea', () => {
  it('al guardar con Enter, lleva el motivo a la vista', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView')
    vi.mocked(saveOwnProfile).mockRejectedValue(OFFLINE)
    const { main, edit, field, submit } = await mountProfile()
    await edit()
    field('Nombre de la empresa *').element.focus()

    await submit()

    expect(scrollIntoView.mock.contexts).toContain(main.get('[role="alert"]').element)
    scrollIntoView.mockRestore()
  })

  it('al reintentar la carga, el foco espera en el título', async () => {
    vi.mocked(getOwnProfile).mockRejectedValueOnce(OFFLINE)
    const { main, button } = await mountProfile()

    await button('Reintentar').trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(main.get('h1').element)
  })
})

it('el segundo toque en «Cancelar» de la imagen no cierra la sesión', async () => {
  vi.mocked(getOwnProfile).mockResolvedValue(WITH_IMAGE)
  const { main, button } = await mountProfile()
  await button('Cambiar imagen').trigger('click')
  const atTheRightOfTheTitle = () => main.get('header button')
  expect(atTheRightOfTheTitle().text()).toBe('Cancelar')

  await atTheRightOfTheTitle().trigger('click')
  await flushPromises()
  await atTheRightOfTheTitle().trigger('click')

  expect(atTheRightOfTheTitle().text()).toBe('Cerrar sesión')
  expect(logout).not.toHaveBeenCalled()
})
