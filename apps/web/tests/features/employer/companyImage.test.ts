import type { ImageShape } from '@swipzen/shared/common'
import { EmployerProfileSchema, type EmployerProfile } from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { getJobs } from '../../../src/api/employer/jobs'
import { getMatches } from '../../../src/api/employer/matches'
import { getOwnProfile, removeCompanyImage } from '../../../src/api/employer/profile'
import { useToast } from '../../../src/composables/useToast'
import { useUpload } from '../../../src/composables/useUpload'
import { cropPhoto, openPhoto } from '../../../src/features/employer/profile/imageCrop'
import { deferred } from '../../deferred'
import { filePicker } from './filePicker'
import { mountEmployer } from './mountEmployer'

vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/matches')
vi.mock('../../../src/api/employer/profile')
vi.mock('../../../src/composables/useUpload')
vi.mock('../../../src/features/employer/profile/imageCrop', { spy: true })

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
const OLD_ID = '3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52'
const NEW_ID = '91d3f0a2-6c4b-4e8d-a7f5-0b2c8e6d1a49'
const WITH_IMAGE: EmployerProfile = { ...PROFILE, imageFileId: OLD_ID, imageShape: 'WIDE' }

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const CANNOT_OPEN = 'No pudimos abrir esa foto. Prueba con otra, en JPG, PNG o WebP.'
const DRAG_IT = 'Arrástrala, o toca lo que quieras al centro.'
const AS_IT_IS = 'Así se verá en tus ofertas.'

const COFFEE = new File(['cafe'], 'cafe.jpg', { type: 'image/jpeg' })
const OVEN = new File(['horno'], 'horno.png', { type: 'image/png' })
const CROP = new File(['recorte'], 'imagen.jpg', { type: 'image/jpeg' })

const { toasts, dismiss } = useToast()
const upload = vi.fn()
const progress = ref(0)
const uploading = ref(false)
const uploadError = ref<string | null>(null)
const liveUrls = new Set<string>()

const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() })

async function mountProfile(profile: EmployerProfile) {
  vi.mocked(getOwnProfile).mockResolvedValue(profile)
  const { wrapper, router } = await mountEmployer('/empresa/perfil')
  const main = wrapper.get('main')
  const button = (text: string) => main.findAll('button').find((b) => b.text() === text)
  const click = async (text: string) => {
    await button(text)!.trigger('click')
    await flushPromises()
  }
  const slider = () => main.find('[role="slider"]')
  return {
    main,
    router,
    button,
    click,
    slider,
    title: () => main.get('h1').text(),
    value: () => slider().attributes('aria-valuenow'),
    press: (key: string, modifiers = {}) => slider().trigger('keydown', { key, ...modifiers }),
    shape: () => main.find<HTMLInputElement>('input[type="radio"]:checked').element.value,
    choose: (shape: ImageShape) => main.get(`input[value="${shape}"]`).setValue(),
    picture: () => main.get('img[alt="Imagen de Panadería Tres Hornos"]').attributes('src'),
    picker: (text: RegExp) => filePicker(main, text),
  }
}

// From the profile of a company without an image, up to the screen where it frames its photo.
async function mountPhoto(photo = bitmap(1200, 900)) {
  vi.mocked(openPhoto).mockResolvedValueOnce(photo)
  const mounted = await mountProfile(PROFILE)
  await mounted.picker(/Agregar imagen/).choose(COFFEE)
  return { ...mounted, photo }
}

async function mountSaved() {
  const mounted = await mountProfile(WITH_IMAGE)
  await mounted.click('Cambiar imagen')
  return mounted
}

beforeEach(() => {
  vi.resetAllMocks()
  progress.value = 0
  uploading.value = false
  uploadError.value = null
  vi.mocked(useUpload).mockReturnValue({ upload, progress, uploading, error: uploadError })
  vi.mocked(cropPhoto).mockResolvedValue(CROP)
  // Some tests leave this screen for Matches.
  vi.mocked(getJobs).mockResolvedValue([])
  vi.mocked(getMatches).mockResolvedValue({ items: [], nextCursor: null })
  upload.mockImplementation(async (path: string) => ({
    ...PROFILE,
    imageFileId: NEW_ID,
    imageShape: new URL(path, 'http://api').searchParams.get('shape'),
  }))
  // jsdom has no object URLs and no pointer capture.
  liveUrls.clear()
  URL.createObjectURL = vi.fn((file) => {
    const url = `blob:${(file as File).name}`
    liveUrls.add(url)
    return url
  })
  URL.revokeObjectURL = vi.fn((url) => void liveUrls.delete(url))
  HTMLElement.prototype.setPointerCapture = vi.fn()
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const toast of toasts.value) dismiss(toast.id)
  // What a test leaves on its way does not belong to the next one.
  startNewSession()
})

describe('agregar la imagen', () => {
  it('al elegir una foto pasa a «Tu imagen», sobre la tarjeta de sus ofertas', async () => {
    const { main, title, slider, button } = await mountPhoto()

    expect(title()).toBe('Tu imagen')
    expect(document.activeElement).toBe(main.get('h1').element)
    expect(main.get('header').text()).toContain(DRAG_IT)
    for (const text of [
      'Panadería Tres Hornos',
      'El cargo de tu oferta',
      'Sueldo',
      'Modalidad y lugar',
      'Tipo de contrato',
      'cafe.jpg',
      'JPG, PNG o WebP',
    ]) {
      expect(main.text()).toContain(text)
    }
    expect(openPhoto).toHaveBeenCalledExactlyOnceWith(COFFEE)
    expect(slider().get('img').attributes('src')).toBe('blob:cafe.jpg')
    expect(button('Guardar')).toBeDefined()
    expect(button('Quitar')).toBeUndefined()
    expect(main.get('dl').isVisible()).toBe(false)
  })

  it('mientras la abre lo dice, y todavía no hay nada que guardar', async () => {
    const answer = deferred<ImageBitmap>()
    vi.mocked(openPhoto).mockReturnValueOnce(answer.promise)
    const { main, picker, button } = await mountProfile(PROFILE)

    await picker(/Agregar imagen/).choose(COFFEE)
    expect(main.get('[role="status"]').text()).toBe('Abriendo la foto')
    expect(button('Guardar')).toBeUndefined()

    answer.resolve(bitmap(1200, 900))
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(button('Guardar')).toBeDefined()
  })

  it.each([
    ['una vertical', bitmap(900, 1600), 'SQUARE', 'vertical', '50 % desde arriba'],
    ['una casi cuadrada', bitmap(1200, 900), 'SQUARE', 'horizontal', '50 % desde la izquierda'],
    ['una apaisada', bitmap(1920, 1080), 'WIDE', 'vertical', '50 % desde arriba'],
    ['una muy ancha', bitmap(4000, 500), 'WIDE', 'horizontal', '50 % desde la izquierda'],
  ] as const)('%s ya viene con su forma y se mueve por lo que sobra', async (...photo) => {
    const [, size, expected, orientation, spoken] = photo
    const { shape, slider } = await mountPhoto(size)

    expect(shape()).toBe(expected)
    expect(slider().attributes()).toMatchObject({
      'aria-label': 'Encuadre',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': '50',
      'aria-valuetext': spoken,
      'aria-orientation': orientation,
      tabindex: '0',
    })
  })

  it('la forma se cambia, y cada una recuerda su encuadre', async () => {
    const { shape, choose, slider, press, value } = await mountPhoto(bitmap(1200, 900))
    await press('ArrowRight')

    await choose('WIDE')
    expect(shape()).toBe('WIDE')
    expect(slider().attributes('aria-orientation')).toBe('vertical')
    expect(value()).toBe('50')

    await choose('SQUARE')
    expect(value()).toBe('55')
  })

  it('lo transparente se ve blanco, que es como se guarda', async () => {
    const { main, slider, choose } = await mountPhoto(bitmap(1368, 456))
    expect(main.get('img').classes()).toContain('bg-white')

    await choose('SQUARE')
    expect(slider().classes()).toContain('bg-white')
  })

  it('si no sobra nada que mover, no pide arrastrarla', async () => {
    const { main, slider, choose, picture } = await mountPhoto(bitmap(1368, 456))

    expect(slider().exists()).toBe(false)
    expect(main.get('header').text()).toContain(AS_IT_IS)
    expect(picture()).toBe('blob:cafe.jpg')

    await choose('SQUARE')
    expect(slider().exists()).toBe(true)
    expect(main.get('header').text()).toContain(DRAG_IT)
  })
})

describe('encuadrar', () => {
  it('con las flechas va de 5 en 5, y con Inicio y Fin llega a los bordes', async () => {
    const { slider, press, value } = await mountPhoto()

    for (const [key, expected] of [
      ['ArrowRight', '55'],
      ['ArrowDown', '60'],
      ['ArrowLeft', '55'],
      ['ArrowUp', '50'],
      ['End', '100'],
      ['ArrowRight', '100'],
      ['Home', '0'],
      ['ArrowLeft', '0'],
    ] as const) {
      await press(key)
      expect(value(), key).toBe(expected)
    }
    await press('ArrowRight')
    expect(slider().get('img').attributes('style')).toContain('object-position: 5% 5%')
  })

  it('solo se queda con sus teclas', async () => {
    const { slider, value } = await mountPhoto()
    const isTaken = (key: string, modifiers = {}) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
      slider().element.dispatchEvent(event)
      return event.defaultPrevented
    }

    // Alt and an arrow go back in the browser.
    expect(isTaken('ArrowLeft', { altKey: true })).toBe(false)
    expect(isTaken('Tab')).toBe(false)
    expect(value()).toBe('50')
    expect(isTaken('ArrowLeft')).toBe(true)
  })

  // On screen the photo is 300 x 225 and shows 300 x 100: it has 125 px to move, up or down.
  async function mountWide() {
    const mounted = await mountPhoto(bitmap(1200, 900))
    await mounted.choose('WIDE')
    const box = new DOMRect(0, 200, 300, 100)
    vi.spyOn(mounted.slider().element, 'getBoundingClientRect').mockReturnValue(box)
    return {
      ...mounted,
      pointer: async (type: string, clientY: number, init: PointerEventInit = {}) => {
        const event = { bubbles: true, pointerId: 1, buttons: 1, clientX: 90, clientY, ...init }
        mounted.slider().element.dispatchEvent(new PointerEvent(type, event))
        await nextTick()
      },
    }
  }

  it('al arrastrarla, la foto sigue al dedo hasta su borde', async () => {
    const { pointer, value } = await mountWide()

    await pointer('pointerdown', 250)
    await pointer('pointermove', 225)
    expect(value()).toBe('70')
    await pointer('pointermove', 275)
    expect(value()).toBe('30')
    await pointer('pointermove', 900)
    expect(value()).toBe('0')
    await pointer('pointerup', 900)
    expect(value()).toBe('0')

    await pointer('pointermove', 250)
    expect(value()).toBe('0')
  })

  it('tocar un punto lo lleva al centro', async () => {
    const { pointer, value } = await mountWide()

    await pointer('pointerdown', 275)
    // A finger never stays completely still.
    await pointer('pointermove', 278)
    expect(value()).toBe('50')
    await pointer('pointerup', 275)

    expect(value()).toBe('70')
  })

  it('deslizar de través, como para bajar la página, no la mueve', async () => {
    const { pointer, value } = await mountWide()

    await pointer('pointerdown', 275, { clientX: 90 })
    await pointer('pointermove', 276, { clientX: 190 })
    await pointer('pointerup', 276, { clientX: 190 })

    expect(value()).toBe('49')
  })

  it('un segundo dedo, el botón derecho y un arrastre que se perdió no la mueven', async () => {
    const { pointer, value } = await mountWide()

    await pointer('pointerdown', 250, { button: 2, buttons: 2 })
    await pointer('pointermove', 200, { buttons: 2 })
    await pointer('pointerup', 200, { button: 2, buttons: 0 })
    expect(value()).toBe('50')

    await pointer('pointerdown', 250)
    await pointer('pointerdown', 210, { pointerId: 2 })
    await pointer('pointermove', 290, { pointerId: 2 })
    await pointer('pointerup', 290, { pointerId: 2 })
    expect(value()).toBe('50')

    // The button was released out of sight, for example over a context menu.
    await pointer('pointermove', 200, { buttons: 0 })
    await pointer('pointermove', 200)
    expect(value()).toBe('50')
  })
})

describe('guardar la imagen', () => {
  it('sube el recorte con su forma, y el perfil la muestra', async () => {
    const { main, click, press, title, picture, button, photo } = await mountPhoto()
    await press('ArrowRight')

    await click('Guardar')

    expect(cropPhoto).toHaveBeenCalledExactlyOnceWith(photo, 'SQUARE', 0.55)
    expect(upload).toHaveBeenCalledExactlyOnceWith('/employers/me/image?shape=SQUARE', CROP, {
      schema: EmployerProfileSchema,
    })
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos tu imagen.' }])
    expect(title()).toBe('Tu empresa')
    expect(main.get('dl').isVisible()).toBe(true)
    expect(picture()).toContain(NEW_ID)
    expect(document.activeElement).toBe(button('Cambiar imagen')!.element)
    expect(photo.close).toHaveBeenCalledOnce()
    expect(liveUrls.size).toBe(0)
  })

  it('mientras sube no se puede cambiar nada, y el avance se dice', async () => {
    const answer = deferred<EmployerProfile>()
    upload.mockReturnValueOnce(answer.promise)
    const { main, button, click, press, value, picker, title } = await mountPhoto()
    const live = () => main.findAll('[aria-live="polite"]').map((region) => region.text())

    await click('Guardar')
    uploading.value = true
    progress.value = 45
    await nextTick()

    expect(main.text()).toContain('Subiendo, 45 %')
    // In quarters, or a screen reader would not stop talking.
    expect(live()).toContain('Subiendo tu imagen, 25 %.')
    expect(button('Cancelar')!.attributes('disabled')).toBeDefined()
    expect(main.get('fieldset').attributes('disabled')).toBeDefined()
    await press('ArrowRight')
    expect(value()).toBe('50')
    const openDialog = new MouseEvent('click', { bubbles: true, cancelable: true })
    picker(/Cambiar/).input.element.dispatchEvent(openDialog)
    expect(openDialog.defaultPrevented).toBe(true)
    await picker(/Cambiar/).choose(OVEN)
    expect(openPhoto).toHaveBeenCalledOnce()

    answer.resolve({ ...PROFILE, imageFileId: NEW_ID, imageShape: 'SQUARE' })
    await flushPromises()
    expect(title()).toBe('Tu empresa')
    expect(upload).toHaveBeenCalledOnce()
  })

  it('si no se puede subir, dice por qué y se puede intentar otra vez', async () => {
    upload.mockRejectedValueOnce(OFFLINE)
    const { main, click, press, title, value, button } = await mountPhoto()
    await press('End')
    button('Guardar')!.element.focus()

    await click('Guardar')

    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
    expect(title()).toBe('Tu imagen')
    expect(value()).toBe('100')
    expect(document.activeElement).toBe(button('Guardar')!.element)
    expect(toasts.value).toEqual([])

    await click('Guardar')
    expect(title()).toBe('Tu empresa')
  })

  it('si el recorte falla, también lo dice', async () => {
    vi.mocked(cropPhoto).mockRejectedValueOnce(new Error('canvas'))
    const { main, click } = await mountPhoto()

    await click('Guardar')

    expect(main.get('[role="alert"]').text()).toContain('error inesperado')
    expect(upload).not.toHaveBeenCalled()
  })

  it('si sale de la pantalla mientras sube y falla, se entera igual', async () => {
    const answer = deferred<EmployerProfile>()
    upload.mockReturnValueOnce(answer.promise)
    const { click, router } = await mountPhoto()

    await click('Guardar')
    await router.push('/empresa/matches')
    await flushPromises()
    answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No sabemos si se guardó tu imagen. No pudimos conectar con el servidor.',
      },
    ])
  })

  it.each(['el logo', 'la imagen'])(
    'si el logo sube al mismo tiempo quedan los dos, aunque %s conteste al final',
    async (last) => {
      const LOGO_ID = '7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31'
      const logo = deferred<EmployerProfile>()
      const image = deferred<EmployerProfile>()
      upload.mockReturnValueOnce(logo.promise).mockReturnValueOnce(image.promise)
      vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1200, 900))
      const { main, picker, picture, click } = await mountProfile(PROFILE)
      await picker(/Subir logo/).choose(OVEN)
      await picker(/Agregar imagen/).choose(COFFEE)
      await click('Guardar')

      // Neither answer knows about the other file.
      const answers = [
        () => logo.resolve({ ...PROFILE, logoFileId: LOGO_ID }),
        () => image.resolve({ ...PROFILE, imageFileId: NEW_ID, imageShape: 'SQUARE' }),
      ]
      for (const answer of last === 'el logo' ? answers.reverse() : answers) {
        answer()
        await flushPromises()
      }

      expect(picture()).toContain(NEW_ID)
      expect(main.get('img[alt^="Logo de"]').attributes('src')).toContain(LOGO_ID)
    },
  )
})

describe('una foto que no se puede abrir', () => {
  const UNREADABLE = new DOMException('', 'InvalidStateError')

  it('la primera: avisa, y se puede elegir otra', async () => {
    vi.mocked(openPhoto).mockRejectedValueOnce(UNREADABLE)
    const { main, picker, button, slider } = await mountProfile(PROFILE)

    await picker(/Agregar imagen/).choose(COFFEE)
    expect(main.get('[role="alert"]').text()).toBe(CANNOT_OPEN)
    expect(main.text()).toContain('cafe.jpg')
    expect(main.text()).not.toContain('El cargo de tu oferta')
    expect(button('Guardar')).toBeUndefined()
    expect(button('Quitar')).toBeUndefined()

    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1200, 900))
    await picker(/Cambiar/).choose(OVEN)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.text()).toContain('horno.png')
    expect(slider().exists()).toBe(true)
  })

  it('al cambiarla: avisa y deja la que estaba, con su encuadre', async () => {
    const { main, picker, press, value, button } = await mountPhoto()
    await press('End')

    vi.mocked(openPhoto).mockRejectedValueOnce(UNREADABLE)
    await picker(/Cambiar/).choose(OVEN)

    expect(main.get('[role="alert"]').text()).toBe(CANNOT_OPEN)
    expect(main.text()).toContain('cafe.jpg')
    expect(value()).toBe('100')
    expect(button('Guardar')).toBeDefined()
  })
})

describe('con una imagen ya guardada', () => {
  it('la muestra en la tarjeta, sin nada que encuadrar', async () => {
    const { main, title, picture, slider, button, picker } = await mountSaved()

    expect(title()).toBe('Tu imagen')
    expect(main.get('header').text()).toContain(AS_IT_IS)
    expect(picture()).toContain(OLD_ID)
    expect(main.text()).toContain('Tu imagen actual')
    expect(picker(/Cambiar/).label()).toBe('Cambiar')
    expect(slider().exists()).toBe(false)
    expect(main.find('fieldset').exists()).toBe(false)
    expect(button('Guardar')).toBeUndefined()
    expect(button('Quitar')).toBeDefined()
  })

  it('al cambiarla por otra se puede encuadrar y guardar', async () => {
    const { main, picker, slider, button, click, title, picture } = await mountSaved()
    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1920, 1080))

    await picker(/Cambiar/).choose(OVEN)
    expect(main.text()).toContain('horno.png')
    expect(main.text()).not.toContain('Tu imagen actual')
    expect(slider().exists()).toBe(true)
    // It would delete the saved one, which is not on screen.
    expect(button('Quitar')).toBeUndefined()

    await click('Guardar')
    expect(upload).toHaveBeenCalledExactlyOnceWith('/employers/me/image?shape=WIDE', CROP, {
      schema: EmployerProfileSchema,
    })
    expect(title()).toBe('Tu empresa')
    expect(picture()).toContain(NEW_ID)
  })

  it('la recién guardada también se abre así, y no con la foto que eligió antes', async () => {
    const { main, click, picture } = await mountPhoto()
    await click('Guardar')

    await click('Cambiar imagen')

    expect(main.text()).toContain('Tu imagen actual')
    expect(picture()).toContain(NEW_ID)
    expect(openPhoto).toHaveBeenCalledOnce()
  })

  it('Quitar la borra y vuelve al perfil', async () => {
    vi.mocked(removeCompanyImage).mockResolvedValueOnce(PROFILE)
    const { main, click, title, picker } = await mountSaved()

    await click('Quitar')

    expect(removeCompanyImage).toHaveBeenCalledOnce()
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Quitaste la imagen.' }])
    expect(title()).toBe('Tu empresa')
    expect(main.find('img').exists()).toBe(false)
    expect(document.activeElement).toBe(picker(/Agregar imagen/).input.element)
  })

  it('si no se puede quitar, dice por qué y sigue ahí', async () => {
    vi.mocked(removeCompanyImage).mockRejectedValueOnce(OFFLINE)
    const { main, click, picture } = await mountSaved()

    await click('Quitar')

    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
    expect(picture()).toContain(OLD_ID)
    expect(toasts.value).toEqual([])
  })
})

describe('cancelar y cambiar de foto', () => {
  it('Cancelar vuelve al perfil sin cambiar nada', async () => {
    const { main, title, click, picker, photo } = await mountPhoto()

    await click('Cancelar')

    expect(title()).toBe('Tu empresa')
    expect(main.find('img').exists()).toBe(false)
    expect(document.activeElement).toBe(picker(/Agregar imagen/).input.element)
    expect(upload).not.toHaveBeenCalled()
    expect(photo.close).toHaveBeenCalledOnce()
    expect(liveUrls.size).toBe(0)
  })

  it('se puede volver a elegir la misma foto', async () => {
    const { title, click, picker } = await mountPhoto()
    await click('Cancelar')
    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1200, 900))

    await picker(/Agregar imagen/).choose(COFFEE)

    expect(title()).toBe('Tu imagen')
  })

  it('al cambiarla suelta la anterior y parte al centro', async () => {
    const { main, picker, photo, press, value } = await mountPhoto()
    await press('End')
    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(900, 1600))

    await picker(/Cambiar/).choose(OVEN)

    expect(main.text()).toContain('horno.png')
    expect(value()).toBe('50')
    expect(photo.close).toHaveBeenCalledOnce()
    expect([...liveUrls]).toEqual(['blob:horno.png'])
  })

  it('si elige otra antes de que abra la primera, queda la última', async () => {
    const slow = deferred<ImageBitmap>()
    const late = bitmap(900, 1600)
    vi.mocked(openPhoto).mockReturnValueOnce(slow.promise)
    const { main, picker, shape } = await mountProfile(PROFILE)
    await picker(/Agregar imagen/).choose(COFFEE)
    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1920, 1080))
    await picker(/Cambiar/).choose(OVEN)

    slow.resolve(late)
    await flushPromises()

    expect(main.text()).toContain('horno.png')
    expect(shape()).toBe('WIDE')
    expect(late.close).toHaveBeenCalledOnce()
  })

  it('una foto que falla cuando ya se eligió otra no avisa nada', async () => {
    const slow = deferred<ImageBitmap>()
    vi.mocked(openPhoto).mockReturnValueOnce(slow.promise)
    const { main, picker } = await mountProfile(PROFILE)
    await picker(/Agregar imagen/).choose(COFFEE)
    vi.mocked(openPhoto).mockResolvedValueOnce(bitmap(1920, 1080))
    await picker(/Cambiar/).choose(OVEN)

    slow.reject(new DOMException('', 'InvalidStateError'))
    await flushPromises()

    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.text()).toContain('horno.png')
  })

  it('si cancela antes de que abra, no queda nada a medias', async () => {
    const slow = deferred<ImageBitmap>()
    const late = bitmap(900, 1600)
    vi.mocked(openPhoto).mockReturnValueOnce(slow.promise)
    const { title, picker, click } = await mountProfile(PROFILE)
    await picker(/Agregar imagen/).choose(COFFEE)
    await click('Cancelar')

    slow.resolve(late)
    await flushPromises()

    expect(title()).toBe('Tu empresa')
    expect(late.close).toHaveBeenCalledOnce()
    expect(liveUrls.size).toBe(0)
  })
})
