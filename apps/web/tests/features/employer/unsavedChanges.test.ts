import type { EmployerProfile, JobOfferForEmployer } from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import {
  changeJobStatus,
  createJob,
  deleteJob,
  getJob,
  getJobs,
  replaceQuestions,
  updateJob,
} from '../../../src/api/employer/jobs'
import { getOwnProfile, saveOwnProfile } from '../../../src/api/employer/profile'
import { useToast } from '../../../src/composables/useToast'
import { useUpload } from '../../../src/composables/useUpload'
import { cropPhoto, openPhoto } from '../../../src/features/employer/profile/imageCrop'
import { isNative } from '../../../src/native/platform'
import { useAuthStore } from '../../../src/stores/auth'
import { deferred } from '../../deferred'
import { filePicker } from './filePicker'
import { mountEmployer } from './mountEmployer'
import { CONTENT, EDIT_PATH, JOB, mountJobForm, NEW_PATH } from './mountJobForm'

vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/profile')
vi.mock('../../../src/composables/useUpload')
vi.mock('../../../src/features/employer/profile/imageCrop', { spy: true })
vi.mock('../../../src/native/platform')

const QUESTION = '¿Descartar lo que escribiste?'

const PROFILE: EmployerProfile = {
  id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
  companyName: 'Panadería Tres Hornos',
  description: 'Pan de masa madre.',
  city: 'San Fernando',
  country: 'Chile',
  website: null,
  logoFileId: null,
  imageFileId: null,
  imageShape: null,
  contactEmail: 'personas@treshornos.example',
  phone: null,
}
const NO_PROFILE = new ApiRequestError(404, 'NOT_FOUND', 'Completa el perfil de tu empresa.')
const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const REFUSED = new ApiRequestError(429, 'RATE_LIMITED', 'Demasiados intentos.')
const PHOTO = new File(['cafe'], 'cafe.jpg', { type: 'image/jpeg' })

const { toasts, dismiss } = useToast()
const upload = vi.fn()

let stored: JobOfferForEmployer

const answer = (discard: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(discard)

function reload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented ? 'pregunta' : 'recarga'
}

// As native/start.ts does with the back button of Android.
async function pressBack() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
  document.dispatchEvent(event)
  await flushPromises()
  return event.defaultPrevented ? 'se queda' : 'sale'
}

function signIn() {
  useAuthStore().user = {
    id: '9d3f7a10-52c4-4e8b-a6f1-0b2c4d6e8f13',
    email: 'personas@treshornos.example',
    role: 'EMPLOYER',
  }
}

async function openJob(path: string, changes: Partial<JobOfferForEmployer> = {}) {
  stored = { ...JOB, ...changes }
  const screen = await mountJobForm(path)
  signIn()
  const { router, click, fill } = screen
  return {
    ...screen,
    leave: async () => {
      await router.push('/empresa/matches')
      await flushPromises()
    },
    write: () => fill({ 'Título *': 'Otro título' }),
    save: () => click('Guardar borrador'),
  }
}

async function openProfile(profile: EmployerProfile | null = PROFILE) {
  if (profile) vi.mocked(getOwnProfile).mockResolvedValue(profile)
  else vi.mocked(getOwnProfile).mockRejectedValue(NO_PROFILE)
  startNewSession()
  const { wrapper, router } = await mountEmployer('/empresa/perfil')
  signIn()
  const main = wrapper.get('main')
  const button = (text: string) => main.findAll('button').find((item) => item.text() === text)!
  const field = (label: string) => {
    const id = main
      .findAll('label')
      .find((item) => item.text() === label)!
      .attributes('for')
    return main.get<HTMLInputElement>(`[id="${id}"]`)
  }
  return {
    main,
    router,
    field,
    click: async (text: string) => {
      await button(text).trigger('click')
      await flushPromises()
    },
    submit: async () => {
      await main.get('form').trigger('submit')
      await flushPromises()
    },
    leave: async () => {
      await router.push('/empresa/matches')
      await flushPromises()
    },
    path: () => router.currentRoute.value.path,
    title: () => main.get('h1').text(),
    choose: () => filePicker(main, /Agregar imagen|Cambiar/).choose(PHOTO),
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  // The next screens ask for their data: they stay loading.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  vi.mocked(getJobs).mockResolvedValue([])
  vi.mocked(getOwnProfile).mockResolvedValue(PROFILE)
  vi.mocked(getJob).mockImplementation(async () => stored)
  vi.mocked(createJob).mockImplementation(async (input) => {
    return (stored = { ...JOB, ...input, companyName: PROFILE.companyName })
  })
  vi.mocked(updateJob).mockImplementation(async (_id, input) => {
    return (stored = { ...stored, ...input, companyName: PROFILE.companyName })
  })
  vi.mocked(changeJobStatus).mockImplementation(async (_id, status) => {
    return (stored = { ...stored, status })
  })
  vi.mocked(replaceQuestions).mockImplementation(async (_id, { questions }) => {
    const saved = questions.map((question, index) => ({
      ...question,
      id: `q${index}`,
      position: index + 1,
    }))
    return (stored = { ...stored, questions: saved })
  })
  vi.mocked(deleteJob).mockResolvedValue()
  vi.mocked(useUpload).mockReturnValue({
    upload,
    progress: ref(0),
    uploading: ref(false),
    error: ref(null),
  })
  vi.mocked(openPhoto).mockResolvedValue({ width: 900, height: 900, close: vi.fn() })
  vi.mocked(cropPhoto).mockResolvedValue(PHOTO)
  URL.createObjectURL = vi.fn(() => 'blob:cafe')
  URL.revokeObjectURL = vi.fn()
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  // What a test leaves on its way does not belong to the next one.
  startNewSession()
})

describe('salir de una oferta a medio escribir', () => {
  const WRITTEN = {
    'Título *': CONTENT.title,
    'Modalidad *': CONTENT.modality,
    'Comuna *': CONTENT.comunaCode,
    'Contrato *': CONTENT.contractType,
    'Jornada *': CONTENT.workSchedule,
    'Categoría *': CONTENT.category,
    'Años de experiencia *': CONTENT.experienceLevel,
    'Resumen *': CONTENT.summary,
    'Experiencia *': CONTENT.sectionExperience,
    'Perfil *': CONTENT.sectionProfile,
    'Funciones *': CONTENT.sectionResponsibilities,
  }

  it('en una oferta nueva pregunta, y lo escrito sigue si se queda', async () => {
    const confirm = answer(false)
    const { write, leave, path, field } = await openJob(NEW_PATH)
    await write()

    await leave()
    expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
    expect(path()).toBe(NEW_PATH)
    expect(field('Título *').element.value).toBe('Otro título')

    confirm.mockReturnValue(true)
    await leave()
    expect(path()).toBe('/empresa/matches')
  })

  it.each([
    ['nueva', NEW_PATH],
    ['guardada', EDIT_PATH],
  ])('una oferta %s sin cambios se deja sin preguntar', async (_name, path) => {
    const confirm = answer(false)
    const screen = await openJob(path, {
      questions: [{ id: 'q0', position: 1, text: '¿Vives cerca?', isRequired: true }],
    })
    expect(reload()).toBe('recarga')

    await screen.leave()
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.path()).toBe('/empresa/matches')
  })

  it('deshacer el cambio deja de preguntar', async () => {
    const { fill, write } = await openJob(EDIT_PATH)
    await write()
    expect(reload()).toBe('pregunta')

    await fill({ 'Título *': JOB.title })
    expect(reload()).toBe('recarga')
  })

  it('una pregunta Sí/No sin guardar también cuenta', async () => {
    const { click } = await openJob(EDIT_PATH)

    await click('Agregar pregunta')

    expect(reload()).toBe('pregunta')
  })

  it('después de guardar no pregunta', async () => {
    const confirm = answer(false)
    const { write, save, leave, path } = await openJob(EDIT_PATH)
    await write()
    await save()

    expect(reload()).toBe('recarga')
    await leave()
    expect(confirm).not.toHaveBeenCalled()
    expect(path()).toBe('/empresa/matches')
  })

  it.each([
    ['Borrador', 'DRAFT'],
    ['Publicar', 'ACTIVE'],
  ])(
    'al crear con %s no pregunta, y en la oferta ya creada vuelve a preguntar si se cambia',
    async (button) => {
      const confirm = answer(false)
      const { fill, click, write, leave, path } = await openJob(NEW_PATH)
      await fill(WRITTEN)

      await click(button)
      expect(createJob).toHaveBeenCalledOnce()
      expect(path()).toBe(EDIT_PATH)
      expect(confirm).not.toHaveBeenCalled()
      expect(reload()).toBe('recarga')

      await write()
      expect(reload()).toBe('pregunta')
      await leave()
      expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
      expect(path()).toBe(EDIT_PATH)
    },
  )

  it('si la oferta se creó pero las preguntas no, sigue preguntando por ellas', async () => {
    vi.mocked(replaceQuestions).mockRejectedValue(OFFLINE)
    const confirm = answer(false)
    const { main, fill, click, leave, path } = await openJob(NEW_PATH)
    await fill(WRITTEN)
    await click('Agregar pregunta')
    await main.get('li textarea').setValue('¿Vives cerca?')

    await click('Borrador')
    expect(path()).toBe(EDIT_PATH)

    await leave()
    expect(confirm).toHaveBeenCalledOnce()
    expect(path()).toBe(EDIT_PATH)
  })

  it('mientras guarda no pregunta', async () => {
    vi.mocked(updateJob).mockReturnValue(new Promise(() => {}))
    const confirm = answer(false)
    const { write, save, leave, path } = await openJob(EDIT_PATH)
    await write()
    await save()

    await leave()
    expect(confirm).not.toHaveBeenCalled()
    expect(path()).toBe('/empresa/matches')
  })

  it('al cerrar la oferta no queda nada que perder', async () => {
    const confirm = answer(false)
    const { write, click, leave, path } = await openJob(EDIT_PATH, { status: 'ACTIVE' })
    await write()

    await click('Cerrar oferta')
    await click('Cerrar oferta')
    expect(reload()).toBe('recarga')
    await leave()
    expect(confirm).not.toHaveBeenCalled()
    expect(path()).toBe('/empresa/matches')
  })

  it('al eliminarla vuelve a las ofertas sin preguntar', async () => {
    const confirm = answer(false)
    const { write, click, path } = await openJob(EDIT_PATH)
    await write()

    await click('Eliminar oferta')
    await click('Eliminar oferta')

    expect(confirm).not.toHaveBeenCalled()
    expect(path()).toBe('/empresa')
  })

  it('si la sesión venció no pregunta', async () => {
    const confirm = answer(false)
    const { write, leave } = await openJob(NEW_PATH)
    await write()
    useAuthStore().user = null

    expect(reload()).toBe('recarga')
    await leave()
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('salir del perfil de la empresa a medio escribir', () => {
  it.each([
    ['al editar', PROFILE],
    ['la primera vez', null],
  ])('%s pregunta antes de ir a otra pantalla o recargar', async (_name, profile) => {
    const confirm = answer(false)
    const screen = await openProfile(profile)
    if (profile) await screen.click('Editar perfil')
    expect(reload()).toBe('recarga')
    await screen.field('Ciudad').setValue('Rengo')
    expect(reload()).toBe('pregunta')

    await screen.leave()
    expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
    expect(screen.path()).toBe('/empresa/perfil')
    expect(screen.field('Ciudad').element.value).toBe('Rengo')

    confirm.mockReturnValue(true)
    await screen.leave()
    expect(screen.path()).toBe('/empresa/matches')
  })

  it.each([
    ['al editar', PROFILE],
    ['la primera vez', null],
  ])('%s, después de guardar no pregunta', async (_name, profile) => {
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const confirm = answer(false)
    const screen = await openProfile(profile)
    if (profile) await screen.click('Editar perfil')
    await screen.field('Nombre de la empresa *').setValue('Otra panadería')
    await screen.field('Correo de contacto').setValue('hola@treshornos.example')
    await screen.submit()

    expect(reload()).toBe('recarga')
    await screen.leave()
    expect(confirm).not.toHaveBeenCalled()
  })

  it.each([
    ['sin respuesta', OFFLINE, 'No sabemos si se guardó el perfil de tu empresa.'],
    ['con un rechazo', REFUSED, 'No guardamos el perfil de tu empresa.'],
  ])(
    'se puede salir mientras guarda, y si termina %s un aviso lo dice',
    async (_name, error, notice) => {
      const saving = deferred<EmployerProfile>()
      vi.mocked(saveOwnProfile).mockReturnValue(saving.promise)
      const confirm = answer(false)
      const screen = await openProfile()
      await screen.click('Editar perfil')
      await screen.field('Ciudad').setValue('Rengo')
      await screen.submit()

      await screen.leave()
      expect(confirm).not.toHaveBeenCalled()
      expect(screen.path()).toBe('/empresa/matches')

      saving.reject(error)
      await flushPromises()
      expect(toasts.value.map(({ message }) => message)).toEqual([`${notice} ${error.message}`])
    },
  )

  it('una imagen elegida y sin guardar también pregunta', async () => {
    const confirm = answer(false)
    const screen = await openProfile()
    await screen.choose()
    expect(screen.title()).toBe('Tu imagen')

    expect(reload()).toBe('pregunta')
    await screen.leave()
    expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
    expect(screen.path()).toBe('/empresa/perfil')
  })

  it('con la imagen ya guardada no pregunta', async () => {
    upload.mockResolvedValue({ ...PROFILE, imageFileId: 'f', imageShape: 'SQUARE' })
    const confirm = answer(false)
    const screen = await openProfile()
    await screen.choose()
    await screen.click('Guardar')

    expect(reload()).toBe('recarga')
    await screen.leave()
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('el botón Atrás de Android en el perfil de la empresa', () => {
  beforeEach(() => {
    vi.mocked(isNative).mockReturnValue(true)
  })

  it('al editar, sin cambios vuelve a la ficha sin preguntar', async () => {
    const confirm = answer(false)
    const screen = await openProfile()
    await screen.click('Editar perfil')

    expect(await pressBack()).toBe('se queda')
    expect(screen.main.find('form').exists()).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(await pressBack()).toBe('sale')
  })

  it('al editar, con cambios pregunta antes de volver', async () => {
    const confirm = answer(false)
    const screen = await openProfile()
    await screen.click('Editar perfil')
    await screen.field('Ciudad').setValue('Rengo')

    expect(await pressBack()).toBe('se queda')
    expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
    expect(screen.field('Ciudad').element.value).toBe('Rengo')

    confirm.mockReturnValue(true)
    await pressBack()
    expect(screen.main.find('form').exists()).toBe(false)
  })

  it('mientras guarda no hace nada', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(new Promise(() => {}))
    const screen = await openProfile()
    await screen.click('Editar perfil')
    await screen.submit()

    expect(await pressBack()).toBe('se queda')
    expect(screen.main.find('form').exists()).toBe(true)
  })

  it('la primera vez no hay ficha detrás: sale de la pantalla', async () => {
    await openProfile(null)
    expect(await pressBack()).toBe('sale')
  })

  it('en la imagen, vuelve a la ficha y pregunta si eligió una foto', async () => {
    const confirm = answer(false)
    const screen = await openProfile()
    await screen.choose()

    expect(await pressBack()).toBe('se queda')
    expect(confirm).toHaveBeenCalledExactlyOnceWith(QUESTION)
    expect(screen.title()).toBe('Tu imagen')

    confirm.mockReturnValue(true)
    await pressBack()
    expect(screen.title()).toBe('Tu empresa')
  })

  it('en el navegador Escape no cierra el formulario', async () => {
    vi.mocked(isNative).mockReturnValue(false)
    const screen = await openProfile()
    await screen.click('Editar perfil')

    expect(await pressBack()).toBe('sale')
    expect(screen.main.find('form').exists()).toBe(true)
  })
})
