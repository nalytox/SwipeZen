import {
  COMUNAS,
  CONTRACT_TYPES,
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  JOB_CATEGORIES,
  LANGUAGES,
  WORK_SCHEDULES,
} from '@swipzen/shared/common'
import {
  canChangeJobStatus,
  type EmployerProfile,
  type JobOfferForEmployer,
  type JobOfferInput,
  type JobQuestionsInput,
} from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import {
  changeJobStatus,
  createJob,
  deleteJob,
  getJob,
  replaceQuestions,
  updateJob,
} from '../../../src/api/employer/jobs'
import { getOwnProfile } from '../../../src/api/employer/profile'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { CONTENT, EDIT_PATH, JOB, mountJobForm, NEW_PATH } from './mountJobForm'

vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/profile')

const PROFILE: EmployerProfile = {
  id: 'ecbd9c6a-62e9-4167-a220-ffad88cd5c34',
  companyName: 'Panadería Tres Hornos',
  description: null,
  city: null,
  country: null,
  website: null,
  logoFileId: null,
  imageFileId: null,
  imageShape: null,
  contactEmail: 'personas@treshornos.example',
  phone: null,
}

const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const WRONG_STATUS = new ApiRequestError(
  409,
  'INVALID_JOB_STATUS',
  'No se puede cambiar la oferta a ese estado.',
)

const LOCKED = new ApiRequestError(
  409,
  'QUESTIONS_LOCKED',
  'No puedes editar las preguntas de una oferta con postulaciones.',
)
const LOST =
  'Lo que escribiste en las preguntas de tu oferta no se guardó: ya recibiste una postulación.'
const KEPT = 'Guardamos lo demás.'
const UNPUBLISHED = 'Guardamos lo demás. Todavía no publicamos tu oferta.'
const NO_QUESTIONS = 'Tu oferta quedó guardada, pero sin las preguntas.'

const asSaved = (questions: JobQuestionsInput['questions']) =>
  questions.map((question, index) => ({ ...question, id: `q${index}`, position: index + 1 }))

const UNCONFIRMED = 'Tu oferta quedó guardada, pero no pudimos confirmar si se publicó.'
const SERVER_ERROR = new ApiRequestError(500, 'INTERNAL', 'Algo salió mal.')

const { toasts, dismiss } = useToast()
const notices = () => toasts.value.map(({ message }) => message)

// The offer in the API. Changing it in a test is what another tab would do.
let stored: JobOfferForEmployer | null

function find(id: string): JobOfferForEmployer {
  if (stored?.id !== id) throw NOT_FOUND
  return stored
}

function save(id: string, input: JobOfferInput, status = JOB.status) {
  // Saving the offer leaves its questions as they are.
  const { questions, areQuestionsLocked } = stored ?? JOB
  return (stored = {
    ...JOB,
    questions,
    areQuestionsLocked,
    ...input,
    companyName: input.companyName ?? PROFILE.companyName,
    id,
    status,
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  stored = null
  vi.mocked(getOwnProfile).mockResolvedValue(PROFILE)
  vi.mocked(createJob).mockImplementation(async (input) => save(JOB.id, input))
  vi.mocked(getJob).mockImplementation(async (id) => find(id))
  vi.mocked(updateJob).mockImplementation(async (id, input) => save(id, input, find(id).status))
  vi.mocked(changeJobStatus).mockImplementation(async (id, status) => {
    if (!canChangeJobStatus(find(id).status, status)) throw WRONG_STATUS
    return (stored = { ...find(id), status })
  })
  vi.mocked(replaceQuestions).mockImplementation(async (id, input) => {
    if (find(id).areQuestionsLocked) throw LOCKED
    return (stored = { ...find(id), questions: asSaved(input.questions) })
  })
  vi.mocked(deleteJob).mockImplementation(async (id) => {
    find(id)
    stored = null
  })
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  // What a test leaves on its way does not belong to the next one.
  startNewSession()
})

function openJob(changes: Partial<JobOfferForEmployer> = {}) {
  stored = { ...JOB, ...changes }
  return mountJobForm(EDIT_PATH)
}

// The same as CONTENT, as a person writes it.
const WRITTEN = {
  'Título *': 'Analista de datos',
  'Modalidad *': 'HYBRID',
  'Comuna *': '06301',
  'Contrato *': 'Plazo fijo',
  'Jornada *': 'Completa',
  'Categoría *': 'Tecnología y datos',
  'Sueldo desde': '$1.200.000',
  Hasta: '1500000',
  'Resumen *': 'Vas a ordenar los datos de reservas.',
  'Años de experiencia *': '1 a 3 años',
  Estudios: 'Técnicos',
  'Otro idioma': 'Inglés',
  'Experiencia *': 'Un año con SQL.\nSe valora Python.',
  'Perfil *': 'Explicas lo técnico en simple.',
  'Funciones *': 'Preparar los reportes de cada semana.',
  'Qué ofrecemos': 'Horario flexible.',
}

async function writeJob() {
  const form = await mountJobForm(NEW_PATH)
  await form.fill(WRITTEN)
  await form.field('Abierta a inclusión laboral').setValue(true)
  return form
}

describe('campos', () => {
  it('parte con el nombre de la empresa y marca lo obligatorio', async () => {
    const { main, field } = await mountJobForm(NEW_PATH)

    expect(main.get('h1').text()).toBe('Nueva oferta')
    expect(field('Empresa *').element.value).toBe('Panadería Tres Hornos')
    for (const label of [
      'Título *',
      'Empresa *',
      'Modalidad *',
      'Comuna *',
      'Contrato *',
      'Jornada *',
      'Categoría *',
      'Resumen *',
      'Años de experiencia *',
      'Experiencia *',
      'Perfil *',
      'Funciones *',
    ]) {
      expect(field(label).attributes('required'), label).toBeDefined()
    }
    for (const label of [
      'Sueldo desde',
      'Hasta',
      'Moneda',
      'Estudios',
      'Otro idioma',
      'Abierta a inclusión laboral',
      'Qué ofrecemos',
    ]) {
      expect(field(label).attributes('required'), label).toBeUndefined()
    }
  })

  it('las preguntas van entre lo que pides y la descripción', async () => {
    const { main } = await mountJobForm(NEW_PATH)

    expect(main.find('[role="note"]').exists()).toBe(false)
    expect(main.findAll('h2').map((title) => title.text())).toEqual([
      'Lo que pides',
      'Preguntas Sí/No',
      'Descripción',
    ])
  })

  it('cada lista trae las opciones comunes, y lo opcional se puede dejar en "No pide"', async () => {
    const { field, options } = await mountJobForm(NEW_PATH)

    expect(options('Modalidad *')).toEqual(['Presencial', 'Híbrido', 'Remoto'])
    expect(options('Contrato *')).toEqual([...CONTRACT_TYPES])
    expect(options('Jornada *')).toEqual([...WORK_SCHEDULES])
    expect(options('Categoría *')).toEqual([...JOB_CATEGORIES])
    expect(options('Años de experiencia *')).toEqual([...EXPERIENCE_LEVELS])
    expect(options('Estudios')).toEqual(['No pide', ...EDUCATION_LEVELS])
    expect(options('Otro idioma')).toEqual(['No pide', ...LANGUAGES])
    expect(options('Moneda')).toEqual(['CLP', 'USD', 'EUR'])
    expect(field('Moneda').element.value).toBe('CLP')
    for (const label of ['Estudios', 'Otro idioma']) {
      expect(field(label).element.value, label).toBe('No pide')
    }
  })

  it('la comuna se elige entre las 346 y deja de ser obligatoria en un trabajo remoto', async () => {
    const { field, options, description } = await mountJobForm(NEW_PATH)
    expect(options('Comuna *')).toHaveLength(COMUNAS.length)
    expect(options('Comuna *')).toContain("Rancagua, O'Higgins")
    expect(description('Comuna *')).toBeUndefined()

    await field('Modalidad *').setValue('REMOTE')

    expect(field('Comuna').attributes('required')).toBeUndefined()
    expect(description('Comuna')).toBe('Opcional en un trabajo remoto.')
    expect(options('Comuna')[0]).toBe('Sin especificar')
  })

  it('al salir de un campo, el monto queda con puntos', async () => {
    const { field } = await mountJobForm(NEW_PATH)

    for (const [label, written, shown] of [
      ['Sueldo desde', '1200000', '1.200.000'],
      ['Hasta', '$1.500.000', '1.500.000'],
      ['Hasta', '1.200,50', '1.200,50'],
    ] as const) {
      await field(label).setValue(written)
      await field(label).trigger('change')
      expect(field(label).element.value, written).toBe(shown)
    }
  })
})

describe('errores', () => {
  it.each(['Borrador', 'Publicar'])(
    'con todo vacío, %s los muestra todos de una vez y va al primero',
    async (text) => {
      const { field, fill, click, description, path } = await mountJobForm(NEW_PATH)
      await fill({ 'Empresa *': '' })

      await click(text)

      for (const [label, message] of [
        ['Título *', 'Este campo es obligatorio.'],
        ['Empresa *', 'Este campo es obligatorio.'],
        ['Modalidad *', 'Elige una modalidad.'],
        ['Comuna *', 'Elige una comuna de la lista.'],
        ['Contrato *', 'Elige un tipo de contrato.'],
        ['Jornada *', 'Elige una jornada.'],
        ['Categoría *', 'Elige una categoría de la lista.'],
        ['Años de experiencia *', 'Elige la experiencia que pides.'],
        ['Experiencia *', 'Este campo es obligatorio.'],
        ['Perfil *', 'Este campo es obligatorio.'],
        ['Funciones *', 'Este campo es obligatorio.'],
      ] as const) {
        expect(description(label), label).toBe(message)
      }
      expect(description('Resumen *')).toContain('Este campo es obligatorio.')
      expect(document.activeElement).toBe(field('Título *').element)
      expect(createJob).not.toHaveBeenCalled()
      expect(path()).toBe(NEW_PATH)
    },
  )

  it.each([
    ['Sueldo desde', '1.200,50', 'Escribe un monto entero, sin decimales.'],
    ['Hasta', '800.000', 'El sueldo máximo no puede ser menor que el mínimo.'],
  ])('%s con «%s» avisa, lleva el foco ahí y deja lo escrito', async (label, value, message) => {
    const { field, fill, click, description } = await writeJob()
    await fill({ [label]: value })

    await click('Publicar')

    expect(description(label)).toBe(message)
    expect(field(label).element.value).toBe(value)
    expect(document.activeElement).toBe(field(label).element)
    expect(createJob).not.toHaveBeenCalled()
  })

  it('los de la API se muestran igual que los propios', async () => {
    const details = [
      { path: 'summary', message: 'Usa hasta 300 caracteres.' },
      { path: 'category', message: 'Elige una categoría de la lista.' },
    ]
    vi.mocked(createJob).mockRejectedValueOnce(
      new ApiRequestError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos.', details),
    )
    const { field, click, description, alert, path } = await writeJob()

    await click('Borrador')

    expect(description('Resumen *')).toContain('Usa hasta 300 caracteres.')
    expect(description('Categoría *')).toBe('Elige una categoría de la lista.')
    expect(document.activeElement).toBe(field('Categoría *').element)
    expect(alert()).toBeNull()
    expect(path()).toBe(NEW_PATH)
  })

  it('uno de la API que no es de ningún campo se muestra junto a los botones', async () => {
    const details = [{ path: 'location', message: 'Usa hasta 120 caracteres.' }]
    vi.mocked(createJob).mockRejectedValueOnce(
      new ApiRequestError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos.', details),
    )
    const { click, alert } = await writeJob()

    await click('Borrador')

    expect(alert()).toBe('Los datos enviados no son válidos.')
  })
})

describe('crear', () => {
  it('Borrador guarda, sigue en la oferta y Atrás no vuelve al formulario vacío', async () => {
    const { main, router, field, click, status, buttons, path } = await writeJob()

    await click('Borrador')

    expect(createJob).toHaveBeenCalledExactlyOnceWith(CONTENT)
    expect(changeJobStatus).not.toHaveBeenCalled()
    expect(path()).toBe(EDIT_PATH)
    expect(main.get('h1').text()).toBe('Editar oferta')
    expect(document.activeElement).toBe(main.get('h1').element)
    expect(status()).toBe('Borrador, sin publicar.')
    expect(buttons()).toEqual([
      'Agregar pregunta',
      'Guardar borrador',
      'Publicar',
      'Eliminar oferta',
    ])
    expect(field('Título *').element.value).toBe('Analista de datos')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos el borrador.' }])
    // It already has what the API answered.
    expect(getJob).not.toHaveBeenCalled()

    router.back()
    await flushPromises()
    expect(path()).toBe('/empresa')
  })

  it('Publicar guarda, publica y sigue en la oferta', async () => {
    const { main, click, status, path } = await writeJob()

    await click('Publicar')

    expect(createJob).toHaveBeenCalledExactlyOnceWith(CONTENT)
    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'ACTIVE')
    expect(path()).toBe(EDIT_PATH)
    expect(status()).toBe('Activa.')
    expect(document.activeElement).toBe(main.get('h1').element)
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Publicamos tu oferta.' }])
  })

  it('si no se pudo publicar lo dice, y al reintentar no crea otra', async () => {
    vi.mocked(changeJobStatus).mockRejectedValueOnce(OFFLINE)
    const { button, fill, click, status, alert, path } = await writeJob()

    await click('Publicar')

    expect(path()).toBe(EDIT_PATH)
    expect(status()).toBe('Borrador, sin publicar.')
    expect(alert()).toBe(`${UNCONFIRMED} No pudimos conectar con el servidor.`)
    expect(document.activeElement).toBe(button('Publicar')!.element)
    expect(notices()).toEqual([])

    await fill({ 'Título *': 'Analista de reservas' })
    await click('Publicar')

    expect(createJob).toHaveBeenCalledTimes(1)
    expect(updateJob).toHaveBeenCalledExactlyOnceWith(JOB.id, {
      ...CONTENT,
      title: 'Analista de reservas',
    })
    expect(status()).toBe('Activa.')
    expect(alert()).toBeNull()
    expect(notices()).toEqual(['Publicamos tu oferta.'])
  })

  it('si el servidor responde que no se pudo publicar, dice que quedó sin publicar', async () => {
    vi.mocked(changeJobStatus).mockRejectedValueOnce(SERVER_ERROR)
    const { click, alert } = await writeJob()

    await click('Publicar')

    expect(alert()).toBe('Tu oferta quedó guardada, pero sin publicar. Algo salió mal.')
  })

  it('si la persona ya empezó a irse, al crear no la devuelve a la oferta', async () => {
    const answer = deferred<JobOfferForEmployer>()
    const arrival = deferred<void>()
    vi.mocked(createJob).mockReturnValue(answer.promise)
    const { router, click, path } = await writeJob()
    await click('Borrador')
    router.beforeEach(() => arrival.promise)

    const leaving = router.push('/empresa/perfil')
    await flushPromises()
    stored = JOB
    answer.resolve(JOB)
    await flushPromises()
    arrival.resolve()
    await leaving
    await flushPromises()

    expect(path()).toBe('/empresa/perfil')
  })

  it.each(['Borrador', 'Publicar'])('un doble clic en %s crea una sola oferta', async (text) => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(createJob).mockReturnValue(answer.promise)
    const { main, button } = await writeJob()

    const { element } = button(text)!
    // Two clicks before the screen can disable the button, and one after.
    element.click()
    element.click()
    await flushPromises()
    element.click()
    // The other buttons are in the inert fields.
    const actions = main.findAll('[data-action]')
    expect(actions).toHaveLength(2)
    for (const item of actions) expect(item.attributes('disabled')).toBeDefined()

    stored = JOB
    answer.resolve(JOB)
    await flushPromises()
    expect(createJob).toHaveBeenCalledTimes(1)
    expect(changeJobStatus).toHaveBeenCalledTimes(text === 'Publicar' ? 1 : 0)
  })

  it('si no se pudo guardar lo dice, y lo escrito sigue ahí', async () => {
    vi.mocked(createJob).mockRejectedValueOnce(OFFLINE)
    const { button, field, click, alert, path } = await writeJob()

    await click('Borrador')

    expect(alert()).toBe('No pudimos conectar con el servidor.')
    expect(path()).toBe(NEW_PATH)
    expect(field('Título *').element.value).toBe('Analista de datos')
    expect(document.activeElement).toBe(button('Borrador')!.element)
    expect(notices()).toEqual([])
  })

  it('si la API dice que falta el perfil de la empresa, se lee por qué', async () => {
    const message = 'Completa el perfil de tu empresa antes de crear una oferta.'
    vi.mocked(createJob).mockRejectedValueOnce(new ApiRequestError(404, 'NOT_FOUND', message))
    const { click, alert } = await writeJob()

    await click('Borrador')

    expect(alert()).toBe(message)
  })

  it('si la persona se va mientras se guarda, no la trae de vuelta', async () => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(createJob).mockReturnValue(answer.promise)
    vi.mocked(changeJobStatus).mockRejectedValue(OFFLINE)
    const { router, click, path } = await writeJob()

    await click('Publicar')
    await router.push('/empresa/perfil')
    answer.resolve(JOB)
    await flushPromises()

    expect(path()).toBe('/empresa/perfil')
    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'ACTIVE')
    // The screen that would say it is gone.
    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: `${UNCONFIRMED} No pudimos conectar con el servidor.`,
      },
    ])
  })
})

describe('editar', () => {
  it('muestra lo guardado', async () => {
    const { field } = await openJob()

    for (const [label, value] of [
      ['Título *', 'Analista de datos'],
      ['Empresa *', 'Panadería Tres Hornos'],
      ['Modalidad *', 'HYBRID'],
      ['Comuna *', '06301'],
      ['Contrato *', 'Plazo fijo'],
      ['Jornada *', 'Completa'],
      ['Categoría *', 'Tecnología y datos'],
      ['Sueldo desde', '1.200.000'],
      ['Hasta', '1.500.000'],
      ['Moneda', 'CLP'],
      ['Resumen *', 'Vas a ordenar los datos de reservas.'],
      ['Años de experiencia *', '1 a 3 años'],
      ['Estudios', 'Técnicos'],
      ['Otro idioma', 'Inglés'],
      ['Experiencia *', 'Un año con SQL.\nSe valora Python.'],
      ['Perfil *', 'Explicas lo técnico en simple.'],
      ['Funciones *', 'Preparar los reportes de cada semana.'],
      ['Qué ofrecemos', 'Horario flexible.'],
    ] as const) {
      expect(field(label).element.value, label).toBe(value)
    }
    expect(field('Abierta a inclusión laboral').element.checked).toBe(true)
  })

  it.each([
    [
      'DRAFT',
      'Borrador, sin publicar.',
      ['Agregar pregunta', 'Guardar borrador', 'Publicar', 'Eliminar oferta'],
    ],
    [
      'ACTIVE',
      'Activa.',
      ['Agregar pregunta', 'Pausar', 'Guardar cambios', 'Cerrar oferta', 'Eliminar oferta'],
    ],
    [
      'PAUSED',
      'Pausada.',
      [
        'Agregar pregunta',
        'Guardar cambios',
        'Volver a publicar',
        'Cerrar oferta',
        'Eliminar oferta',
      ],
    ],
  ] as const)('una %s dice "%s" y ofrece %j', async (current, phrase, actions) => {
    const { main, status, buttons } = await openJob({ status: current })

    expect(main.get('h1').text()).toBe('Editar oferta')
    expect(status()).toBe(phrase)
    expect(buttons()).toEqual(actions)
  })

  it('una cerrada no muestra el formulario: dice qué era y que ya no se puede publicar', async () => {
    const { main, buttons } = await openJob({ status: 'CLOSED' })

    expect(main.get('h1').text()).toBe('Oferta cerrada')
    expect(buttons()).toEqual(['Eliminar oferta'])
    expect(main.find('form').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Analista de datos')
    expect(main.text()).toContain('Vas a ordenar los datos de reservas.')
    expect(main.text()).toContain(
      'Esta oferta ya no recibe postulaciones ni se puede volver a publicar.',
    )
  })

  it.each([
    ['DRAFT', 'Guardar borrador', 'Guardamos el borrador.', 'Borrador, sin publicar.'],
    ['ACTIVE', 'Guardar cambios', 'Guardamos los cambios.', 'Activa.'],
    ['PAUSED', 'Guardar cambios', 'Guardamos los cambios.', 'Pausada.'],
  ] as const)(
    'en una %s, «%s» guarda y no cambia el estado',
    async (current, text, notice, phrase) => {
      const { button, fill, click, status } = await openJob({ status: current })
      await fill({ 'Título *': 'Analista de reservas' })

      await click(text)

      expect(updateJob).toHaveBeenCalledExactlyOnceWith(JOB.id, {
        ...CONTENT,
        title: 'Analista de reservas',
      })
      expect(changeJobStatus).not.toHaveBeenCalled()
      expect(notices()).toEqual([notice])
      expect(status()).toBe(phrase)
      expect(document.activeElement).toBe(button(text)!.element)
    },
  )

  it.each(['DRAFT', 'ACTIVE', 'PAUSED'] as const)(
    'en una %s, Enter desde un campo guarda y no cambia el estado',
    async (current) => {
      const { main } = await openJob({ status: current })

      expect(main.findAll('[type="submit"]')).toHaveLength(1)
      main.get<HTMLButtonElement>('[type="submit"]').element.click()
      await flushPromises()

      expect(updateJob).toHaveBeenCalledTimes(1)
      expect(changeJobStatus).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['DRAFT', 'Publicar'],
    ['PAUSED', 'Volver a publicar'],
  ] as const)('en una %s, «%s» guarda antes de publicar', async (current, text) => {
    const { main, fill, click, status } = await openJob({ status: current })
    await fill({ 'Título *': 'Analista de reservas' })

    await click(text)

    expect(updateJob).toHaveBeenCalledExactlyOnceWith(JOB.id, {
      ...CONTENT,
      title: 'Analista de reservas',
    })
    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'ACTIVE')
    expect(vi.mocked(updateJob).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(changeJobStatus).mock.invocationCallOrder[0]!,
    )
    expect(status()).toBe('Activa.')
    expect(notices()).toEqual(['Publicamos tu oferta.'])
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it('Pausar no guarda lo que esté escrito, y lo escrito no se pierde', async () => {
    const { main, field, fill, click, status } = await openJob({ status: 'ACTIVE' })
    await fill({ 'Título *': 'Analista de reservas' })

    await click('Pausar')

    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'PAUSED')
    expect(updateJob).not.toHaveBeenCalled()
    expect(status()).toBe('Pausada.')
    expect(notices()).toEqual(['Pausamos la oferta.'])
    expect(field('Título *').element.value).toBe('Analista de reservas')
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it('si otra pestaña la cambió, muestra cómo está sin perder lo escrito', async () => {
    const { field, fill, click, status, buttons, alert } = await openJob({ status: 'ACTIVE' })
    await fill({ 'Título *': 'Analista de reservas' })
    stored = { ...JOB, status: 'PAUSED' }

    await click('Pausar')

    expect(status()).toBe('Pausada.')
    expect(buttons()).toContain('Volver a publicar')
    expect(notices()).toEqual(['Esta oferta ya había cambiado. Ahora está pausada.'])
    expect(alert()).toBeNull()
    expect(field('Título *').element.value).toBe('Analista de reservas')
  })

  it('si tampoco se puede saber cómo está, lo dice y deja reintentar', async () => {
    const { button, click, status } = await openJob({ status: 'ACTIVE' })
    stored = { ...JOB, status: 'PAUSED' }
    vi.mocked(getJob).mockRejectedValueOnce(OFFLINE)

    await click('Pausar')

    expect(toasts.value).toMatchObject([
      { kind: 'error', message: 'No pudimos conectar con el servidor.' },
    ])
    expect(status()).toBe('Activa.')
    expect(button('Pausar')!.attributes('disabled')).toBeUndefined()
  })

  it('si otra pestaña la eliminó, lo dice', async () => {
    const { main, click } = await openJob()
    stored = null

    await click('Guardar borrador')

    expect(main.get('h2').text()).toBe('No encontramos esa oferta')
    expect(main.find('form').exists()).toBe(false)
  })

  it('una oferta anterior a D-028 se abre, y lo que le falta queda por elegir', async () => {
    const { field, click, description } = await openJob({
      comunaCode: null,
      contractType: 'Plazo fijo, 6 meses',
      workSchedule: null,
      experienceLevel: null,
      educationLevel: null,
      language: null,
    })
    expect(field('Título *').element.value).toBe('Analista de datos')

    const pending = ['Comuna *', 'Contrato *', 'Jornada *', 'Años de experiencia *']
    for (const label of pending) expect(field(label).element.value, label).toBe('')
    await click('Guardar borrador')

    for (const label of pending) expect(description(label), label).toMatch(/^Elige /)
    expect(updateJob).not.toHaveBeenCalled()
  })

  it('una moneda que no está en la lista se conserva, aunque se pruebe otra', async () => {
    const { field, options } = await openJob({ salaryCurrency: 'ARS' })
    expect(field('Moneda').element.value).toBe('ARS')

    await field('Moneda').setValue('CLP')

    expect(options('Moneda')).toEqual(['CLP', 'USD', 'EUR', 'ARS'])
  })

  describe('al pasar a otra oferta', () => {
    const other = {
      ...JOB,
      id: 'b7d9e1f3-5a2c-4c8e-9f10-6d4b2a8c0e57',
      title: 'Panadera o panadero',
      status: 'PAUSED',
    } as const

    it('la carga, aunque la anterior termine de cargar después', async () => {
      const answer = deferred<JobOfferForEmployer>()
      vi.mocked(getJob).mockReturnValueOnce(answer.promise)
      const { router, field, status } = await openJob()

      stored = other
      await router.push(`/empresa/ofertas/${other.id}/editar`)
      answer.resolve(JOB)
      await flushPromises()

      expect(field('Título *').element.value).toBe('Panadera o panadero')
      expect(status()).toBe('Pausada.')
    })

    it('lo que se estaba guardando en la anterior no la toca', async () => {
      const answer = deferred<JobOfferForEmployer>()
      vi.mocked(updateJob).mockReturnValueOnce(answer.promise)
      const { router, field, click, status } = await openJob()
      await click('Guardar borrador')

      stored = other
      await router.push(`/empresa/ofertas/${other.id}/editar`)
      await flushPromises()
      field('Resumen *').element.focus()
      answer.resolve(JOB)
      await flushPromises()

      expect(field('Título *').element.value).toBe('Panadera o panadero')
      expect(status()).toBe('Pausada.')
      expect(document.activeElement).toBe(field('Resumen *').element)
      await click('Guardar cambios')
      expect(vi.mocked(updateJob).mock.lastCall![0]).toBe(other.id)
    })
  })
})

describe('mientras guarda', () => {
  async function holdSave(changes: Partial<JobOfferForEmployer> = {}) {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(updateJob).mockReturnValueOnce(answer.promise)
    const form = await openJob(changes)
    const enter = async (label: string) => {
      form.field(label).element.focus()
      await form.main.get('form').trigger('submit')
      await flushPromises()
    }
    const finish = async () => {
      answer.resolve(stored!)
      await flushPromises()
    }
    return { ...form, answer, enter, finish }
  }

  it('no se puede escribir en los campos, y después sí', async () => {
    const { field, click, finish } = await holdSave()

    await click('Guardar borrador')
    for (const label of ['Título *', 'Resumen *', 'Qué ofrecemos']) {
      expect(field(label).element.closest('[inert]'), label).not.toBeNull()
    }

    await finish()
    expect(field('Título *').element.closest('[inert]')).toBeNull()
  })

  it.each(['Título *', 'Resumen *'])('el foco vuelve a %s, donde estaba', async (label) => {
    const { field, enter, finish } = await holdSave()

    await enter(label)
    await finish()

    expect(document.activeElement).toBe(field(label).element)
  })

  it('si la persona llevó el foco a otra parte, se queda ahí', async () => {
    const { menu, enter, finish } = await holdSave()
    await enter('Título *')
    const link = menu.get<HTMLAnchorElement>('a').element
    link.focus()

    await finish()

    expect(document.activeElement).toBe(link)
  })

  it.each([
    ['Guardar borrador', 'No guardamos tu oferta.'],
    ['Pausar', 'No pudimos pausar tu oferta.'],
  ])('si la persona se va y «%s» falla, el aviso dice de qué habla', async (text, about) => {
    const answer = deferred<JobOfferForEmployer>()
    const api = text === 'Pausar' ? changeJobStatus : updateJob
    vi.mocked(api).mockReturnValueOnce(answer.promise)
    const { router, click } = await openJob({ status: text === 'Pausar' ? 'ACTIVE' : 'DRAFT' })

    await click(text)
    await router.push('/empresa/perfil')
    answer.reject(OFFLINE)
    await flushPromises()

    expect(notices()).toEqual([`${about} No pudimos conectar con el servidor.`])
  })
})

describe('si otra pestaña la cambió', () => {
  const change = (changes: Partial<JobOfferForEmployer>) => (stored = { ...stored!, ...changes })

  it('lo que no se tocó toma lo nuevo, y al volver a publicar no repone lo viejo', async () => {
    const { field, fill, click } = await openJob({ status: 'ACTIVE' })
    await fill({ 'Título *': 'Analista de reservas' })
    change({ title: 'Analista', salaryMin: 1_300_000 })

    await click('Pausar')
    expect(field('Sueldo desde').element.value).toBe('1.300.000')
    expect(field('Título *').element.value).toBe('Analista de reservas')
    await click('Volver a publicar')

    expect(updateJob).toHaveBeenCalledExactlyOnceWith(JOB.id, {
      ...CONTENT,
      title: 'Analista de reservas',
      salaryMin: 1_300_000,
    })
  })

  it('lo mismo al descubrirlo por un cambio de estado que ya no vale', async () => {
    const { field, click } = await openJob({ status: 'ACTIVE' })
    change({ status: 'PAUSED', summary: 'Otro resumen.' })

    await click('Pausar')

    expect(field('Resumen *').element.value).toBe('Otro resumen.')
  })

  it('lo ya guardado cuenta como no tocado, aunque la API lo haya recortado', async () => {
    const { field, fill, click } = await openJob({ status: 'ACTIVE' })
    await fill({ 'Título *': '  Analista de reservas ' })
    await click('Guardar cambios')
    change({ title: 'Analista' })

    await click('Pausar')

    expect(field('Título *').element.value).toBe('Analista')
  })

  it.each([
    ['ACTIVE', 'PAUSED', 'pausada'],
    ['ACTIVE', 'CLOSED', 'cerrada'],
    ['PAUSED', 'ACTIVE', 'activa'],
  ] as const)(
    'al guardar cambios de una %s que ahora está %s, lo dice',
    async (before, after, word) => {
      const { click } = await openJob({ status: before })
      change({ status: after })

      await click('Guardar cambios')

      expect(notices()).toEqual([`Guardamos los cambios. Esta oferta ahora está ${word}.`])
    },
  )
})

describe('ofertas antiguas', () => {
  it.each([
    ['REMOTE', null, 'Latinoamérica'],
    ['ONSITE', '13125', 'Quilicura, Santiago'],
  ] as const)(
    'una %s sin cambiar la comuna conserva su lugar',
    async (modality, comunaCode, location) => {
      const { click } = await openJob({ modality, comunaCode, location })

      await click('Guardar borrador')

      expect(vi.mocked(updateJob).mock.lastCall![1]).toMatchObject({ comunaCode, location })
    },
  )

  it('dice qué tenía cada lista que ya no está', async () => {
    const { description } = await openJob({
      contractType: 'Plazo fijo, 6 meses',
      workSchedule: 'Media jornada flexible',
      category: 'Datos',
    })

    for (const [label, saved] of [
      ['Contrato *', 'Plazo fijo, 6 meses'],
      ['Jornada *', 'Media jornada flexible'],
      ['Categoría *', 'Datos'],
    ] as const) {
      expect(description(label), label).toBe(`Tenías «${saved}», que ya no está en la lista.`)
    }
  })

  it('no dice nada de lo que está en la lista o venía vacío', async () => {
    const { description } = await openJob({ workSchedule: null })

    for (const label of ['Contrato *', 'Jornada *', 'Categoría *']) {
      expect(description(label), label).toBeUndefined()
    }
  })
})

describe('textos largos', () => {
  it('no se recortan al pegarlos: se avisa', async () => {
    const { field, fill, click, description } = await openJob()
    const labels = ['Resumen *', 'Experiencia *', 'Perfil *', 'Funciones *', 'Qué ofrecemos']
    for (const label of labels) expect(field(label).attributes('maxlength'), label).toBeUndefined()

    await fill({ 'Resumen *': 'a'.repeat(301) })
    await click('Guardar borrador')

    expect(description('Resumen *')).toContain('Usa hasta 300 caracteres.')
    expect(updateJob).not.toHaveBeenCalled()
  })

  it('un sueldo cortado se nota', async () => {
    const { field } = await mountJobForm(NEW_PATH)

    for (const label of ['Sueldo desde', 'Hasta']) {
      expect(field(label).classes(), label).toContain('text-ellipsis')
    }
  })
})

describe('cerrar y eliminar', () => {
  it.each(['Cerrar oferta', 'Eliminar oferta'])(
    'el botón que confirma «%s» lee la consecuencia',
    async (text) => {
      const { dialog, button, click } = await openJob({ status: 'ACTIVE' })

      await click(text)

      const id = button(text)!.attributes('aria-describedby')
      expect(dialog().get(`[id="${id}"]`).text()).toMatch(/no se puede/i)
    },
  )

  it('mientras se guarda, no se puede cerrar ni eliminar', async () => {
    vi.mocked(updateJob).mockReturnValueOnce(deferred<JobOfferForEmployer>().promise)
    const { button, click } = await openJob({ status: 'ACTIVE' })

    await click('Guardar cambios')

    for (const text of ['Cerrar oferta', 'Eliminar oferta']) {
      expect(button(text)!.attributes('disabled'), text).toBeDefined()
    }
  })

  it('Cerrar pide confirmar, y al cancelar no pasa nada', async () => {
    const { dialog, button, buttons, click, status } = await openJob({ status: 'ACTIVE' })

    await click('Cerrar oferta')
    expect(dialog().text()).toContain(
      'Dejará de aparecer en Explorar y no se puede volver a abrir.',
    )
    await click('Cancelar')

    expect(dialog().exists()).toBe(false)
    expect(changeJobStatus).not.toHaveBeenCalled()
    expect(status()).toBe('Activa.')
    expect(buttons()).toContain('Guardar cambios')
    expect(document.activeElement).toBe(button('Cerrar oferta')!.element)
  })

  it.each(['ACTIVE', 'PAUSED'] as const)('una %s confirmada queda cerrada', async (current) => {
    const { main, dialog, click, buttons } = await openJob({ status: current })

    await click('Cerrar oferta')
    await click('Cerrar oferta')

    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'CLOSED')
    expect(dialog().exists()).toBe(false)
    expect(main.get('h1').text()).toBe('Oferta cerrada')
    expect(buttons()).toEqual(['Eliminar oferta'])
    expect(notices()).toEqual(['Cerramos la oferta.'])
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it.each(['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED'] as const)(
    'una %s se elimina al confirmar, y vuelve a Ofertas',
    async (current) => {
      const { router, dialog, button, click, path } = await openJob({ status: current })

      await click('Eliminar oferta')
      expect(dialog().text()).toContain(
        'Desaparece de tus ofertas y de Explorar, y no se puede deshacer.',
      )
      expect(deleteJob).not.toHaveBeenCalled()
      expect(button('Eliminar oferta')!.classes()).toContain('bg-danger')
      await click('Eliminar oferta')

      expect(deleteJob).toHaveBeenCalledExactlyOnceWith(JOB.id)
      expect(path()).toBe('/empresa')
      expect(dialog().exists()).toBe(false)
      expect(notices()).toEqual(['Eliminamos la oferta.'])

      router.back()
      await flushPromises()
      expect(path()).toBe('/empresa')
    },
  )

  // Even when nobody had applied yet: someone may have since it was opened.
  it('Eliminar dice qué pasa con quienes esperan', async () => {
    const { dialog, click } = await openJob({ areQuestionsLocked: false })

    await click('Eliminar oferta')

    expect(dialog().text()).toContain(
      'Si alguien espera tu respuesta, quedará como no seleccionado.',
    )
  })

  it('si falla lo dice ahí mismo y se puede reintentar', async () => {
    vi.mocked(deleteJob).mockRejectedValueOnce(OFFLINE)
    const { click, alert, path } = await openJob()

    await click('Eliminar oferta')
    await click('Eliminar oferta')
    expect(alert()).toBe('No pudimos conectar con el servidor.')
    expect(path()).toBe(EDIT_PATH)

    await click('Eliminar oferta')
    expect(path()).toBe('/empresa')
  })

  it('un doble clic en Eliminar la borra una vez, y mientras tanto no se puede salir', async () => {
    const answer = deferred<void>()
    vi.mocked(deleteJob).mockReturnValue(answer.promise)
    const { dialog, button, click } = await openJob()
    await click('Eliminar oferta')

    const { element } = button('Eliminar oferta')!
    element.click()
    element.click()
    await flushPromises()
    await click('Volver')

    expect(deleteJob).toHaveBeenCalledTimes(1)
    expect(dialog().exists()).toBe(true)
  })

  it('si otra pestaña ya la eliminó, lo dice', async () => {
    const { main, dialog, click } = await openJob()
    stored = null

    await click('Eliminar oferta')
    await click('Eliminar oferta')

    expect(dialog().exists()).toBe(false)
    expect(main.get('h2').text()).toBe('No encontramos esa oferta')
    expect(notices()).toEqual([])
    expect(document.activeElement).toBe(main.get('h1').element)
  })

  it('si otra pestaña ya la cerró, muestra cómo está', async () => {
    const { main, dialog, click } = await openJob({ status: 'ACTIVE' })
    stored = { ...JOB, status: 'CLOSED' }

    await click('Cerrar oferta')
    await click('Cerrar oferta')

    expect(dialog().exists()).toBe(false)
    expect(main.get('h1').text()).toBe('Oferta cerrada')
    expect(notices()).toEqual(['Esta oferta ya había cambiado. Ahora está cerrada.'])
    expect(document.activeElement).toBe(main.get('h1').element)
  })
})

describe('estados de la pantalla', () => {
  it.each([NEW_PATH, EDIT_PATH])('en %s el menú tiene encendida "Ofertas"', async (path) => {
    const { menu } = await mountJobForm(path)

    const lit = menu.findAll('[aria-current]')
    expect(lit.map((link) => [link.text(), link.attributes('aria-current')])).toEqual([
      ['Ofertas', 'true'],
    ])
  })

  it.each([
    [NEW_PATH, getOwnProfile, PROFILE],
    [EDIT_PATH, getJob, JOB],
  ] as const)(
    '%s: mientras carga lo dice, y después muestra el formulario',
    async (path, api, value) => {
      const answer = deferred<never>()
      vi.mocked(api).mockReturnValueOnce(answer.promise)

      const { main } = await mountJobForm(path)
      expect(main.find('[role="status"]').exists()).toBe(true)
      expect(main.find('form').exists()).toBe(false)

      answer.resolve(value as never)
      await flushPromises()
      expect(main.find('[role="status"]').exists()).toBe(false)
      expect(main.find('form').exists()).toBe(true)
    },
  )

  it.each([
    [NEW_PATH, getOwnProfile],
    [EDIT_PATH, getJob],
  ] as const)('%s: si no se puede cargar, avisa y deja reintentar', async (path, api) => {
    stored = JOB
    vi.mocked(api).mockRejectedValueOnce(OFFLINE)

    const { main, click, alert } = await mountJobForm(path)
    expect(alert()).toContain('No pudimos conectar con el servidor.')
    expect(main.find('form').exists()).toBe(false)

    await click('Reintentar')
    expect(alert()).toBeNull()
    expect(main.find('form').exists()).toBe(true)
  })

  it('una oferta que no existe lo dice, con un enlace a Ofertas', async () => {
    const { main } = await mountJobForm(EDIT_PATH)

    expect(main.get('h2').text()).toBe('No encontramos esa oferta')
    expect(main.get('a').attributes('href')).toBe('/empresa')
    expect(main.find('form').exists()).toBe(false)
  })

  it('sin perfil de empresa pide completarlo, en vez del formulario', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)

    const { main } = await mountJobForm(NEW_PATH)

    expect(main.get('h2').text()).toBe('Completa el perfil de tu empresa')
    expect(main.get('a').attributes('href')).toBe('/empresa/perfil')
    expect(main.find('form').exists()).toBe(false)
  })
})

describe('preguntas', () => {
  const SAVED = asSaved([
    { text: '¿Vives en San Fernando?', isRequired: true },
    { text: '¿Tienes licencia?', isRequired: false },
  ])
  const SAVED_INPUT = SAVED.map(({ text, isRequired }) => ({ text, isRequired }))

  type Form = Awaited<ReturnType<typeof mountJobForm>>

  const press = async ({ main }: Form, name: string) => {
    await main.get(`button[aria-label="${name}"]`).trigger('click')
    await flushPromises()
  }
  const ask = async (form: Form, ...texts: string[]) => {
    for (const text of texts) {
      const count = form.main.findAll('fieldset textarea').length
      await form.click('Agregar pregunta')
      await form.field(`Pregunta ${count + 1} *`).setValue(text)
    }
  }
  const written = ({ main }: Form) =>
    main.findAll<HTMLTextAreaElement>('fieldset textarea').map((question) => question.element.value)
  const order = (api: (...args: never[]) => unknown) => vi.mocked(api).mock.invocationCallOrder[0]!

  it('al crear, guarda la oferta, después las preguntas y al final publica', async () => {
    const form = await writeJob()
    await ask(form, '  ¿Sabes SQL? ', '¿Tienes licencia?')

    await form.click('Publicar')

    expect(replaceQuestions).toHaveBeenCalledExactlyOnceWith(JOB.id, {
      questions: [
        { text: '¿Sabes SQL?', isRequired: true },
        { text: '¿Tienes licencia?', isRequired: true },
      ],
    })
    expect(order(createJob)).toBeLessThan(order(replaceQuestions))
    expect(order(replaceQuestions)).toBeLessThan(order(changeJobStatus))
    expect(written(form)).toEqual(['  ¿Sabes SQL? ', '¿Tienes licencia?'])
    expect(notices()).toEqual(['Publicamos tu oferta.'])
  })

  it('muestra las guardadas, y sin tocarlas no las envía', async () => {
    const form = await openJob({ questions: SAVED })
    expect(written(form)).toEqual(SAVED.map(({ text }) => text))
    await form.fill({ 'Título *': 'Analista de reservas' })
    await form.fill({ 'Pregunta 1 *': ' ¿Vives en San Fernando?  ' })

    await form.click('Guardar borrador')

    expect(updateJob).toHaveBeenCalledTimes(1)
    expect(replaceQuestions).not.toHaveBeenCalled()
  })

  it('moverlas, sin cambiar nada más, cuenta como cambio', async () => {
    const form = await openJob({ questions: SAVED })
    await press(form, 'Bajar pregunta 1')

    await form.click('Guardar borrador')

    expect(replaceQuestions).toHaveBeenCalledExactlyOnceWith(JOB.id, {
      questions: [...SAVED_INPUT].reverse(),
    })
    expect(notices()).toEqual(['Guardamos el borrador.'])
  })

  it('quitarlas todas envía la lista vacía', async () => {
    const form = await openJob({ questions: SAVED })
    await press(form, 'Quitar pregunta 2')
    await press(form, 'Quitar pregunta 1')

    await form.click('Guardar borrador')

    expect(replaceQuestions).toHaveBeenCalledExactlyOnceWith(JOB.id, { questions: [] })
  })

  it('las que nadie tocó siguen a las de la oferta', async () => {
    const form = await openJob({ status: 'ACTIVE', questions: SAVED })
    stored = { ...stored!, questions: asSaved([{ text: '¿Sabes SQL?', isRequired: true }]) }

    await form.click('Pausar')

    expect(written(form)).toEqual(['¿Sabes SQL?'])
  })

  it('una vacía detiene todo antes de enviar, con el foco en ella', async () => {
    const form = await writeJob()
    await ask(form, '¿Sabes SQL?', '   ')

    await form.click('Publicar')

    expect(form.description('Pregunta 2 *')).toBe('Este campo es obligatorio.')
    expect(document.activeElement).toBe(form.field('Pregunta 2 *').element)
    expect(createJob).not.toHaveBeenCalled()
    expect(replaceQuestions).not.toHaveBeenCalled()
  })

  it('el foco va al primer error de la pantalla, sea de un campo o de una pregunta', async () => {
    const form = await openJob()
    await ask(form, ' ')
    await form.fill({ 'Funciones *': '' })

    await form.click('Guardar borrador')

    expect(document.activeElement).toBe(form.field('Pregunta 1 *').element)
    expect(updateJob).not.toHaveBeenCalled()
  })

  it('Pausar no las envía ni las revisa, y lo escrito se queda', async () => {
    const form = await openJob({ status: 'ACTIVE' })
    await ask(form, '¿Sabes SQL?', ' ')
    await form.click('Guardar cambios')

    await form.click('Pausar')

    expect(replaceQuestions).not.toHaveBeenCalled()
    expect(form.description('Pregunta 2 *')).toBeUndefined()
    expect(written(form)).toEqual(['¿Sabes SQL?', ' '])
  })

  it.each([
    [SERVER_ERROR, `${NO_QUESTIONS} Todavía no la publicamos. Algo salió mal.`],
    [
      OFFLINE,
      'Tu oferta quedó guardada, pero no pudimos confirmar si se guardaron las preguntas. ' +
        `Todavía no la publicamos. ${OFFLINE.message}`,
    ],
  ])('si fallan lo dice, no publica y reintentar no crea otra oferta', async (error, notice) => {
    vi.mocked(replaceQuestions).mockRejectedValueOnce(error)
    const form = await writeJob()
    await ask(form, '¿Sabes SQL?')

    await form.click('Publicar')

    expect(form.path()).toBe(EDIT_PATH)
    expect(form.alert()).toBe(notice)
    expect(changeJobStatus).not.toHaveBeenCalled()
    expect(written(form)).toEqual(['¿Sabes SQL?'])

    await form.click('Publicar')

    expect(createJob).toHaveBeenCalledTimes(1)
    expect(updateJob).toHaveBeenCalledTimes(1)
    expect(replaceQuestions).toHaveBeenCalledTimes(2)
    expect(changeJobStatus).toHaveBeenCalledExactlyOnceWith(JOB.id, 'ACTIVE')
    expect(form.alert()).toBeNull()
  })

  it('con postulaciones se leen y no se editan', async () => {
    const form = await openJob({ questions: SAVED, areQuestionsLocked: true })

    expect(form.main.text()).toContain('las preguntas no se pueden cambiar.')
    expect(form.main.find('fieldset').exists()).toBe(false)
    await form.click('Guardar borrador')
    expect(replaceQuestions).not.toHaveBeenCalled()
  })

  const lockedByNow = () => (stored = { ...stored!, areQuestionsLocked: true })
  const kinds = () => toasts.value.map(({ kind, message }) => [kind, message])

  // The editor is read only, with what the offer has and not what was written.
  const expectSavedOnly = ({ main }: Form) => {
    expect(main.find('fieldset').exists()).toBe(false)
    expect(main.text()).toContain('¿Vives en San Fernando?')
    expect(main.text()).not.toContain('¿Sabes SQL?')
  }

  async function writeOver(changes: Partial<JobOfferForEmployer>) {
    const form = await openJob({ questions: SAVED, ...changes })
    await form.fill({ 'Pregunta 1 *': '¿Sabes SQL?' })
    return form
  }

  it('al pausar, si ya hay una postulación, avisa que lo escrito no se guardó', async () => {
    const form = await writeOver({ status: 'ACTIVE' })
    lockedByNow()

    await form.click('Pausar')

    expect(kinds()).toEqual([
      ['error', LOST],
      ['success', 'Pausamos la oferta.'],
    ])
    expectSavedOnly(form)
  })

  it('lo mismo al descubrirlo porque otra pestaña la cambió', async () => {
    const form = await writeOver({ status: 'ACTIVE' })
    stored = { ...lockedByNow(), status: 'PAUSED' }

    await form.click('Pausar')

    expect(notices()).toEqual([LOST, 'Esta oferta ya había cambiado. Ahora está pausada.'])
    expectSavedOnly(form)
  })

  it('sin nada escrito en las preguntas, que lleguen otras y bloqueadas no avisa', async () => {
    const form = await openJob({ status: 'ACTIVE', questions: SAVED })
    stored = { ...lockedByNow(), questions: asSaved([{ text: '¿Sabes SQL?', isRequired: true }]) }

    await form.click('Pausar')

    expect(notices()).toEqual(['Pausamos la oferta.'])
    expect(form.main.text()).toContain('¿Sabes SQL?')
  })

  it('una agregada y dejada en blanco no cuenta como escrita', async () => {
    const form = await openJob({ status: 'ACTIVE', questions: SAVED })
    await form.click('Agregar pregunta')
    lockedByNow()

    await form.click('Pausar')

    expect(notices()).toEqual(['Pausamos la oferta.'])
    expectSavedOnly(form)
  })

  it.each([
    ['Guardar cambios', KEPT],
    ['Volver a publicar', UNPUBLISHED],
  ])('«%s»: si la oferta vuelve bloqueada, no envía las preguntas', async (text, kept) => {
    const form = await writeOver({ status: 'PAUSED' })
    lockedByNow()

    await form.click(text)

    expect(updateJob).toHaveBeenCalledTimes(1)
    expect(replaceQuestions).not.toHaveBeenCalled()
    expect(changeJobStatus).not.toHaveBeenCalled()
    expect(kinds()).toEqual([
      ['error', LOST],
      ['info', kept],
    ])
    expect(form.alert()).toBeNull()
    expectSavedOnly(form)
  })

  it('con 409 queda bloqueado con las guardadas, sin volver a pedir la oferta', async () => {
    vi.mocked(replaceQuestions).mockRejectedValueOnce(LOCKED)
    const form = await writeOver({ status: 'PAUSED' })

    await form.click('Volver a publicar')

    expect(getJob).toHaveBeenCalledTimes(1)
    expect(changeJobStatus).not.toHaveBeenCalled()
    expect(notices()).toEqual([LOST, UNPUBLISHED])
    expect(form.alert()).toBeNull()
    expectSavedOnly(form)
  })

  it('si se guardaron pero se perdió la respuesta, al reintentar no avisa de más', async () => {
    vi.mocked(replaceQuestions).mockImplementationOnce(async (_, input) => {
      stored = { ...stored!, questions: asSaved(input.questions) }
      throw OFFLINE
    })
    const form = await writeOver({ status: 'ACTIVE' })
    await form.click('Guardar cambios')
    lockedByNow()

    await form.click('Guardar cambios')

    expect(replaceQuestions).toHaveBeenCalledTimes(1)
    expect(notices()).toEqual(['Guardamos los cambios.'])
    expect(form.main.text()).toContain('¿Sabes SQL?')
  })

  it('guardar dos veces seguidas las envía una sola vez', async () => {
    const form = await writeOver({ status: 'ACTIVE' })

    await form.click('Guardar cambios')
    await form.click('Guardar cambios')

    expect(updateJob).toHaveBeenCalledTimes(2)
    expect(replaceQuestions).toHaveBeenCalledTimes(1)
  })

  it.each([
    [
      LOCKED,
      [
        ['error', LOST],
        ['info', KEPT],
      ],
    ],
    [SERVER_ERROR, [['error', `${NO_QUESTIONS} Algo salió mal.`]]],
  ])('si la persona ya se fue, se envían igual y el aviso sale aparte', async (error, expected) => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(updateJob).mockReturnValueOnce(answer.promise)
    vi.mocked(replaceQuestions).mockRejectedValueOnce(error)
    const form = await openJob()
    await ask(form, '¿Sabes SQL?')

    await form.click('Guardar borrador')
    await form.router.push('/empresa/perfil')
    answer.resolve(JOB)
    await flushPromises()

    expect(replaceQuestions).toHaveBeenCalledTimes(1)
    expect(kinds()).toEqual(expected)
  })
})

describe('si entretanto entra otra cuenta', () => {
  it.each(['se guarda', 'falla'])('un guardado que %s no avisa ni publica', async (end) => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(createJob).mockReturnValueOnce(answer.promise)
    const { click, router } = await writeJob()
    await click('Publicar')

    await router.push('/empresa')
    startNewSession()
    if (end === 'se guarda') answer.resolve({ ...JOB, status: 'DRAFT' })
    else answer.reject(OFFLINE)
    await flushPromises()

    expect(notices()).toEqual([])
    expect(changeJobStatus).not.toHaveBeenCalled()
  })

  it('si pasa mientras se guardan las preguntas, no publica ni avisa', async () => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(replaceQuestions).mockReturnValueOnce(answer.promise)
    const { click, field, router } = await writeJob()
    await click('Agregar pregunta')
    await field('Pregunta 1 *').setValue('¿Sabes SQL?')
    await click('Publicar')

    await router.push('/empresa')
    startNewSession()
    answer.resolve({ ...JOB, status: 'DRAFT', areQuestionsLocked: true })
    await flushPromises()

    expect(replaceQuestions).toHaveBeenCalledTimes(1)
    expect(notices()).toEqual([])
    expect(changeJobStatus).not.toHaveBeenCalled()
  })

  it('al publicar una ya guardada tampoco avisa', async () => {
    const answer = deferred<JobOfferForEmployer>()
    vi.mocked(changeJobStatus).mockReturnValueOnce(answer.promise)
    const { click, router } = await openJob({ status: 'ACTIVE' })
    await click('Pausar')

    await router.push('/empresa')
    startNewSession()
    answer.resolve({ ...JOB, status: 'PAUSED' })
    await flushPromises()

    expect(notices()).toEqual([])
  })

  it.each([
    ['Cerrar oferta', 'se logra'],
    ['Cerrar oferta', 'falla'],
    ['Eliminar oferta', 'se logra'],
    ['Eliminar oferta', 'falla'],
  ])('%s: si %s después, no avisa', async (text, end) => {
    const closing = deferred<JobOfferForEmployer>()
    const deleting = deferred<void>()
    vi.mocked(changeJobStatus).mockReturnValueOnce(closing.promise)
    vi.mocked(deleteJob).mockReturnValueOnce(deleting.promise)
    const { button, click, router } = await openJob({ status: 'ACTIVE' })
    await click(text)
    button(text)!.element.click()
    await flushPromises()

    await router.push('/empresa')
    startNewSession()
    if (end === 'falla') {
      const unused = text === 'Cerrar oferta' ? deleting : closing
      unused.promise.catch(() => {})
      closing.reject(OFFLINE)
      deleting.reject(OFFLINE)
    } else {
      closing.resolve({ ...JOB, status: 'CLOSED' })
      deleting.resolve()
    }
    await flushPromises()

    expect(notices()).toEqual([])
  })
})

describe('un doble clic en las preguntas', () => {
  const QUESTIONS = [
    '¿Tienes licencia clase B?',
    '¿Puedes trabajar los sábados?',
    '¿Usas SAP?',
  ].map((text, index) => ({
    id: `8a1b2c3d-4e5f-4a6b-8c7d-00000000000${index}`,
    text,
    position: index + 1,
    isRequired: true,
  }))

  async function openQuestions() {
    const { main } = await openJob({ questions: QUESTIONS })
    const written = () =>
      main
        .findAll<HTMLTextAreaElement>('[data-question] textarea')
        .map(({ element }) => element.value)
    const press = (label: string, detail: number) =>
      main.get(`[aria-label="${label}"]`).trigger('click', { detail })
    return { written, press }
  }

  it('en «Quitar» quita una sola', async () => {
    const { written, press } = await openQuestions()

    // The next question takes the place of the one that goes, with its button under the pointer.
    for (const detail of [1, 2]) await press('Quitar pregunta 1', detail)

    expect(written()).toEqual(['¿Puedes trabajar los sábados?', '¿Usas SAP?'])
  })

  it('en «Bajar» el segundo no deshace el primero', async () => {
    const { written, press } = await openQuestions()

    await press('Bajar pregunta 1', 1)
    await press('Bajar pregunta 1', 2)

    expect(written()[1]).toBe('¿Tienes licencia clase B?')
  })

  it('con el teclado, repetir sí cuenta', async () => {
    const { written, press } = await openQuestions()

    for (const detail of [0, 0]) await press('Quitar pregunta 1', detail)

    expect(written()).toEqual(['¿Usas SAP?'])
  })
})

describe('volver a una oferta que se está guardando', () => {
  async function leaveAndReturn() {
    const answer = deferred<void>()
    stored = { ...JOB, status: 'ACTIVE' }
    vi.mocked(updateJob).mockImplementationOnce(async (id, input) => {
      await answer.promise
      return save(id, input, 'ACTIVE')
    })
    const screen = await mountJobForm(EDIT_PATH)
    await screen.field('Título *').setValue('Analista de reservas')
    await screen.click('Guardar cambios')
    await screen.router.push('/empresa')
    await screen.router.push(EDIT_PATH)
    await flushPromises()
    return { ...screen, answer }
  }

  it('muestra lo que quedó guardado', async () => {
    const { field, answer } = await leaveAndReturn()

    answer.resolve()
    await flushPromises()

    expect(notices()).toEqual(['Guardamos los cambios.'])
    // With the old one here, the next save would bring it back.
    expect(field('Título *').element.value).toBe('Analista de reservas')
  })

  it('también si es nueva y aún faltan sus preguntas', async () => {
    const answer = deferred<void>()
    const withQuestions = vi.mocked(replaceQuestions).getMockImplementation()!
    vi.mocked(replaceQuestions).mockImplementationOnce(async (id, questions) => {
      await answer.promise
      return withQuestions(id, questions)
    })
    const { click, field, router, main } = await writeJob()
    await click('Agregar pregunta')
    await field('Pregunta 1 *').setValue('¿Sabes SQL?')
    await click('Publicar')
    await router.push('/empresa')
    await router.push(EDIT_PATH)
    await flushPromises()
    expect(main.find('form').exists()).toBe(false)

    answer.resolve()
    await flushPromises()

    expect(field('Pregunta 1 *').element.value).toBe('¿Sabes SQL?')
    expect(main.text()).toContain('Activa.')
  })

  it('si tarda demasiado lo dice, en vez de mostrar lo viejo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const pending = leaveAndReturn()
      await vi.advanceTimersByTimeAsync(0)
      const { main } = await pending
      await vi.advanceTimersByTimeAsync(10_000)

      expect(main.text()).toContain('Tus últimos cambios aún se están guardando.')
      expect(main.find('form').exists()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('un fallo que no se puede dejar de ver', () => {
  it('al guardar con Enter, lleva el motivo a la vista', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView')
    vi.mocked(updateJob).mockRejectedValue(OFFLINE)
    const { main, field } = await openJob({ status: 'ACTIVE' })
    await field('Título *').setValue('Analista de reservas')
    field('Título *').element.focus()

    await main.get('form').trigger('submit')
    await flushPromises()

    expect(scrollIntoView.mock.contexts).toContain(main.get('[role="alert"]').element)
    scrollIntoView.mockRestore()
  })

  it.each([
    ['Cerrar oferta', changeJobStatus, 'No sabemos si se cerró tu oferta.'],
    ['Eliminar oferta', deleteJob, 'No sabemos si se eliminó tu oferta.'],
  ] as const)(
    'en «%s», si la persona ya volvió a Ofertas, avisa ahí',
    async (text, request, lead) => {
      const answer = deferred<never>()
      vi.mocked(request).mockReturnValue(answer.promise)
      const { router, click } = await openJob({ status: 'ACTIVE' })
      await click(text)
      await click(text)
      await router.push('/empresa')
      await flushPromises()

      answer.reject(OFFLINE)
      await flushPromises()

      expect(toasts.value).toMatchObject([{ kind: 'error' }])
      expect(notices()[0]).toContain(lead)
    },
  )

  it('en una oferta recién creada, si eliminarla falla lo dice en el diálogo', async () => {
    vi.mocked(deleteJob).mockRejectedValue(OFFLINE)
    const { click, alert } = await writeJob()
    await click('Borrador')

    await click('Eliminar oferta')
    await click('Eliminar oferta')

    expect(alert()).toBe('No pudimos conectar con el servidor.')
  })

  it('al reintentar la carga, el foco espera en el título', async () => {
    vi.mocked(getJob).mockRejectedValueOnce(OFFLINE)
    stored = { ...JOB }
    const { click } = await mountJobForm(EDIT_PATH)

    await click('Reintentar')

    expect(document.activeElement?.tagName).toBe('H1')
  })
})
