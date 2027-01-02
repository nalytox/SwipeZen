import type { Resume } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFile } from '../../../src/api/candidate/files'
import {
  deleteExperience,
  getOwnProfile,
  getResumes,
  saveOwnProfile,
} from '../../../src/api/candidate/profile'
import { useToast } from '../../../src/composables/useToast'
import { isNative } from '../../../src/native/platform'
import { shareFile } from '../../../src/native/shareFile'
import { deferred } from '../../deferred'
import { mountProfile, NOT_FOUND, OFFLINE, PROFILE } from './mountProfile'
import { chooseFile, fakeFile, FakeXhr, filePicker } from './uploads'

vi.mock('../../../src/api/candidate/profile')
vi.mock('../../../src/api/candidate/files')
vi.mock('../../../src/native/platform')
vi.mock('../../../src/native/shareFile')

const CURRENT: Resume = {
  id: '88888888-8888-4888-8888-888888888888',
  fileId: '88888888-0000-4888-8888-888888888888',
  originalName: 'cv-rocio-2026.pdf',
  size: 48213,
  isCurrent: true,
  createdAt: '2026-12-20T15:30:00.000Z',
}
const PREVIOUS: Resume = {
  ...CURRENT,
  id: '99999999-9999-4999-8999-999999999999',
  fileId: '99999999-0000-4999-8999-999999999999',
  originalName: 'cv-rocio-2025.pdf',
  isCurrent: false,
  createdAt: '2025-03-10T15:30:00.000Z',
}
const UPLOADED: Resume = {
  ...CURRENT,
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  fileId: 'aaaaaaaa-0000-4aaa-8aaa-aaaaaaaaaaaa',
  originalName: 'cv-nuevo.pdf',
  createdAt: '2026-12-25T15:30:00.000Z',
}
const PDF = fakeFile('cv-nuevo.pdf', 'application/pdf')
const DATA_READY = 'Tus datos están completos para postular.'
const KEEPS_VERSION = 'Cada postulación conserva la versión del CV con que la enviaste.'

const { toasts, dismiss } = useToast()
const saved: { name: string; href: string }[] = []

async function mountResumes() {
  const mounted = await mountProfile()
  const { main } = mounted
  return {
    ...mounted,
    picker: (label: string) => filePicker(main, label),
    previous: () =>
      main.findAll('ul[aria-labelledby="previous-resumes"] li').map((li) => li.text()),
    download: (name: string) => {
      const found = main.findAll('button').find((item) => item.text() === name)
      if (!found) throw new Error(`No se puede descargar «${name}»`)
      return found
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  saved.length = 0
  FakeXhr.sent = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  // jsdom has no object URLs and does not download.
  URL.createObjectURL = vi.fn(() => 'blob:cv')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, href: this.href })
  })
  vi.mocked(getOwnProfile).mockResolvedValue(structuredClone(PROFILE))
  vi.mocked(getResumes).mockResolvedValue([CURRENT, PREVIOUS])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('versiones del CV', () => {
  it('muestra la vigente, las anteriores y qué pasa con las postulaciones', async () => {
    const { main, picker, previous } = await mountResumes()

    expect(main.text()).toContain('Vigente, la subiste el 20 de diciembre de 2026')
    expect(main.text()).toContain(KEEPS_VERSION)
    expect(main.text()).toContain('Versiones anteriores')
    expect(previous()).toHaveLength(1)
    expect(previous()[0]).toContain('cv-rocio-2025.pdf')
    expect(previous()[0]).toContain('La subiste el 10 de marzo de 2025')
    expect(picker('Subir otra versión').attributes('accept')).toBe('application/pdf')
  })

  it('sin CV ofrece subirlo, y no habla de versiones anteriores', async () => {
    vi.mocked(getResumes).mockResolvedValue([])
    const { main, picker } = await mountResumes()

    expect(main.text()).toContain('Aún no subes tu CV.')
    expect(main.text()).toContain(KEEPS_VERSION)
    expect(picker('Subir CV').exists()).toBe(true)
    expect(main.text()).not.toContain('Versiones anteriores')
  })

  it('mientras carga lo dice, sin tapar el perfil', async () => {
    const answer = deferred<Resume[]>()
    vi.mocked(getResumes).mockReturnValue(answer.promise)
    const { main } = await mountResumes()

    expect(main.get('[role="status"]').text()).toBe('Cargando tu CV')
    expect(main.text()).toContain('Rocío Paredes')
    expect(main.text()).toContain(DATA_READY)
    expect(main.text()).not.toMatch(/subir tu CV|Tienes todo/)

    answer.resolve([CURRENT])
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.text()).toContain('cv-rocio-2026.pdf')
    expect(main.text()).not.toContain(DATA_READY)
  })

  it('si no carga, avisa y deja reintentar, sin botar el resto del perfil', async () => {
    vi.mocked(getResumes).mockRejectedValueOnce(OFFLINE)
    const { main, click } = await mountResumes()

    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')
    expect(main.text()).toContain('Rocío Paredes')
    expect(main.text()).toContain('Jefa de mantención')
    // Nobody knows yet whether it is missing.
    expect(main.text()).toContain(DATA_READY)
    expect(main.text()).not.toMatch(/te falta|subir tu CV|Tienes todo/)

    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.text()).toContain('cv-rocio-2026.pdf')
    // On the CV and not on the title of the page, which on a phone is far away.
    expect(document.activeElement?.textContent).toContain('cv-rocio-2026.pdf')
    expect(document.activeElement?.textContent).not.toContain('Rocío Paredes')
  })

  it('una cuenta sin perfil no pide las versiones', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
    await mountResumes()

    expect(getResumes).not.toHaveBeenCalled()
  })
})

describe('subir el CV', () => {
  it('el primero queda vigente y completa lo que faltaba para postular', async () => {
    vi.mocked(getResumes).mockResolvedValue([])
    const { main, picker, previous } = await mountResumes()
    expect(main.text()).toContain('Para postular solo te falta subir tu CV.')

    await chooseFile(picker('Subir CV'), PDF)
    expect(FakeXhr.last.path).toBe('/candidates/me/resume')
    expect(FakeXhr.last.file).toBe(PDF)
    await FakeXhr.last.respond(201, UPLOADED)

    expect(main.text()).toContain('Tienes todo para postular.')
    expect(main.text()).toContain('cv-nuevo.pdf')
    expect(previous()).toEqual([])
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos tu CV.' }])
  })

  it('otra versión pasa a ser la vigente y las demás quedan como anteriores, en orden', async () => {
    const { main, picker, previous } = await mountResumes()

    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.respond(201, UPLOADED)

    expect(main.text()).toContain('Vigente, la subiste el 25 de diciembre de 2026')
    expect(previous().map((text) => text.match(/^\S+\.pdf/)?.[0])).toEqual([
      'cv-rocio-2026.pdf',
      'cv-rocio-2025.pdf',
    ])
    expect(previous().join()).not.toContain('Vigente')
  })

  it.each([
    ['otro tipo', fakeFile('cv.docx', 'application/msword'), 'El CV tiene que ser un PDF.'],
    ['muy pesado', fakeFile('cv.pdf', 'application/pdf', 5.1), 'El CV puede pesar hasta 5 MB.'],
  ])('revisa el archivo antes de subirlo: %s', async (_case, file, message) => {
    const { main, picker } = await mountResumes()

    await chooseFile(picker('Subir otra versión'), file)

    expect(FakeXhr.sent).toHaveLength(0)
    expect(main.get('[role="alert"]').text()).toBe(message)
  })

  it('si la API lo rechaza, muestra el mensaje y se puede elegir el mismo otra vez', async () => {
    const { main, picker } = await mountResumes()

    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.respond(415, {})
    expect(main.get('[role="alert"]').text()).toContain('Ese tipo de archivo no está permitido.')
    expect(main.text()).toContain('Vigente, la subiste el 20 de diciembre de 2026')

    await chooseFile(picker('Subir otra versión'), PDF)
    expect(FakeXhr.sent).toHaveLength(2)
  })

  it('si termina mientras se edita el perfil, la versión nueva está al volver', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue(structuredClone(PROFILE))
    const { main, picker, click } = await mountResumes()

    await chooseFile(picker('Subir otra versión'), PDF)
    await click('Editar perfil')
    await FakeXhr.last.respond(201, UPLOADED)
    await click('Cancelar')

    expect(main.text()).toContain('Vigente, la subiste el 25 de diciembre de 2026')
    expect(getResumes).toHaveBeenCalledTimes(1)
  })
})

describe('si se pierde la respuesta del CV', () => {
  const NOTICE = 'No sabemos si se guardó tu CV. No pudimos conectar con el servidor.'

  it('lo dice y muestra las versiones que tiene la API', async () => {
    const { main, picker, previous } = await mountResumes()
    await chooseFile(picker('Subir otra versión'), PDF)
    vi.mocked(getResumes).mockResolvedValue([UPLOADED, { ...CURRENT, isCurrent: false }, PREVIOUS])
    await FakeXhr.last.fail()

    expect(main.get('[role="alert"]').text()).toBe(NOTICE)
    expect(main.text()).toContain('Vigente, la subiste el 25 de diciembre de 2026')
    expect(previous()).toHaveLength(2)
  })

  it('si tampoco puede traerlas, se queda con el aviso y deja subirlo otra vez', async () => {
    const { main, picker } = await mountResumes()
    await chooseFile(picker('Subir otra versión'), PDF)
    vi.mocked(getResumes).mockRejectedValue(OFFLINE)
    await FakeXhr.last.fail()

    expect(main.get('[role="alert"]').text()).toBe(NOTICE)
    expect(picker('Subir otra versión').exists()).toBe(true)
  })

  it('no pisa con la respuesta a una versión que se subió después', async () => {
    const late = deferred<Resume[]>()
    const { main, picker } = await mountResumes()
    vi.mocked(getResumes).mockReturnValueOnce(late.promise)
    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.fail()
    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.respond(201, UPLOADED)

    late.resolve([CURRENT, PREVIOUS])
    await flushPromises()
    expect(main.text()).toContain('Vigente, la subiste el 25 de diciembre de 2026')
  })

  it('si la API lo rechazó, no vuelve a pedirlas', async () => {
    const { picker } = await mountResumes()
    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.respond(415, {})
    expect(getResumes).toHaveBeenCalledTimes(1)
  })
})

describe('una subida del CV en curso', () => {
  it.each(['mientras carga', 'con el error a la vista', 'después de reintentar'])(
    'sobrevive a una recarga del perfil que falla, y termina %s',
    async (moment) => {
      vi.mocked(deleteExperience).mockRejectedValue(NOT_FOUND)
      const reload = deferred<typeof PROFILE>()
      const { main, picker, click, previous } = await mountResumes()
      await chooseFile(picker('Subir otra versión'), PDF)
      const finish = (when: string) => when === moment && FakeXhr.last.respond(201, UPLOADED)

      vi.mocked(getOwnProfile).mockReturnValueOnce(reload.promise)
      await click('Borrar Jefa de mantención en Frigorífico Sur')
      await click('Borrar')
      await finish('mientras carga')
      reload.reject(OFFLINE)
      await flushPromises()
      expect(main.text()).toContain('No pudimos cargar tu perfil')
      await finish('con el error a la vista')
      await click('Reintentar')
      await finish('después de reintentar')

      expect(main.text()).toContain('Vigente, la subiste el 25 de diciembre de 2026')
      expect(previous()).toHaveLength(2)
    },
  )

  it('si la API lo rechaza después de salir, el aviso dice de qué es', async () => {
    const { picker, leave } = await mountResumes()
    await chooseFile(picker('Subir otra versión'), PDF)
    leave()
    await FakeXhr.last.respond(415, {})
    await flushPromises()
    expect(toasts.value).toMatchObject([
      { kind: 'error', message: expect.stringMatching(/^No pudimos subir tu CV\. /) },
    ])
  })

  it('si falla después de salir, avisa que el CV no se subió', async () => {
    const { picker, leave } = await mountResumes()
    await chooseFile(picker('Subir otra versión'), PDF)

    leave()
    await FakeXhr.last.fail()

    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No sabemos si se guardó tu CV. No pudimos conectar con el servidor.',
      },
    ])
  })
})

describe('descargar el CV', () => {
  it('pide el archivo con la sesión, lo guarda con su nombre y libera la URL', async () => {
    vi.useFakeTimers()
    const answer = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(answer.promise)
    const { main, download } = await mountResumes()

    await download('cv-rocio-2026.pdf').trigger('click')
    await download('cv-rocio-2026.pdf').trigger('click')
    expect(fetchFile).toHaveBeenCalledExactlyOnceWith(CURRENT.fileId, expect.any(AbortSignal))
    expect(main.text()).toContain('Descargando…')

    answer.resolve(new Blob(['%PDF']))
    await flushPromises()
    expect(saved).toEqual([{ name: 'cv-rocio-2026.pdf', href: 'blob:cv' }])
    expect(main.text()).not.toContain('Descargando…')

    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:cv')
  })

  it('las anteriores también se descargan', async () => {
    vi.mocked(fetchFile).mockResolvedValue(new Blob(['%PDF']))
    const { download } = await mountResumes()

    await download('cv-rocio-2025.pdf').trigger('click')
    await flushPromises()

    expect(fetchFile).toHaveBeenCalledExactlyOnceWith(PREVIOUS.fileId, expect.any(AbortSignal))
    expect(saved).toMatchObject([{ name: 'cv-rocio-2025.pdf' }])
  })

  it('si falla, avisa y se puede intentar otra vez', async () => {
    vi.mocked(fetchFile)
      .mockRejectedValueOnce(OFFLINE)
      .mockResolvedValueOnce(new Blob(['%PDF']))
    const { download } = await mountResumes()

    await download('cv-rocio-2026.pdf').trigger('click')
    await flushPromises()
    expect(saved).toEqual([])
    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No pudimos descargar tu CV. No pudimos conectar con el servidor.',
      },
    ])

    await download('cv-rocio-2026.pdf').trigger('click')
    await flushPromises()
    expect(saved).toHaveLength(1)
  })

  it.each([
    ['llega', (answer: ReturnType<typeof deferred<Blob>>) => answer.resolve(new Blob(['%PDF']))],
    ['falla', (answer: ReturnType<typeof deferred<Blob>>) => answer.reject(OFFLINE)],
  ])('al salir se cancela: si igual %s, no guarda ni avisa', async (_case, settle) => {
    const answer = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(answer.promise)
    const { download, leave } = await mountResumes()
    await download('cv-rocio-2026.pdf').trigger('click')

    leave()
    expect(vi.mocked(fetchFile).mock.calls[0]![1]!.aborted).toBe(true)
    settle(answer)
    await flushPromises()

    expect(saved).toEqual([])
    expect(toasts.value).toEqual([])
  })

  it('subir otra versión no corta la descarga que está en camino', async () => {
    const answer = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(answer.promise)
    const { download, picker } = await mountResumes()
    await download('cv-rocio-2026.pdf').trigger('click')

    await chooseFile(picker('Subir otra versión'), PDF)
    await FakeXhr.last.respond(201, UPLOADED)
    answer.resolve(new Blob(['%PDF']))
    await flushPromises()

    expect(saved).toMatchObject([{ name: 'cv-rocio-2026.pdf' }])
  })
})

describe('bajar el CV en la app', () => {
  beforeEach(() => vi.mocked(isNative).mockReturnValue(true))

  it('abre el menú de compartir, porque el WebView no baja enlaces blob:', async () => {
    const file = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    vi.mocked(fetchFile).mockResolvedValue(file)
    const { download } = await mountResumes()

    await download(CURRENT.originalName).trigger('click')
    await vi.waitFor(() => expect(shareFile).toHaveBeenCalledWith(file, CURRENT.originalName))
    expect(saved).toHaveLength(0)
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('si el teléfono no puede guardarlo, lo dice', async () => {
    vi.mocked(fetchFile).mockResolvedValue(new Blob(['x']))
    vi.mocked(shareFile).mockRejectedValue(new Error('sin espacio'))
    const { download } = await mountResumes()

    await download(CURRENT.originalName).trigger('click')
    await vi.waitFor(() => expect(toasts.value).toHaveLength(1))
    expect(toasts.value[0]).toMatchObject({ kind: 'error' })
    expect(toasts.value[0]?.message).toMatch(/^No pudimos descargar tu CV\./)
  })
})
