import type { CandidateProfile } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFile } from '../../../src/api/candidate/files'
import {
  deleteExperience,
  getOwnProfile,
  getResumes,
  saveOwnProfile,
} from '../../../src/api/candidate/profile'
import { startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { isNative } from '../../../src/native/platform'
import { shrinkPhoto } from '../../../src/native/shrinkPhoto'
import { deferred } from '../../deferred'
import { mountProfile, NOT_FOUND, OFFLINE, PROFILE } from './mountProfile'
import { chooseFile, fakeFile, FakeXhr, filePicker } from './uploads'

vi.mock('../../../src/api/candidate/profile')
vi.mock('../../../src/api/candidate/files')
vi.mock('../../../src/native/platform')
vi.mock('../../../src/native/shrinkPhoto')

const OLD = '66666666-6666-4666-8666-666666666666'
const NEW = '77777777-7777-4777-8777-777777777777'
const NEWER = '88888888-8888-4888-8888-888888888888'
const PNG = fakeFile('foto.png', 'image/png')

const { toasts, dismiss } = useToast()
const liveUrls = new Set<string>()

const withPhoto = (photoFileId: string | null): CandidateProfile => ({
  ...structuredClone(PROFILE),
  photoFileId,
})

async function mountPhoto() {
  const mounted = await mountProfile()
  return {
    ...mounted,
    photo: () => mounted.main.find<HTMLImageElement>('img[alt="Tu foto de perfil"]'),
    picker: (label: string) => filePicker(mounted.main, label),
    // Deleting something that is already gone makes the page load the profile again.
    reload: async () => {
      vi.mocked(deleteExperience).mockRejectedValueOnce(NOT_FOUND)
      await mounted.click('Borrar Jefa de mantención en Frigorífico Sur')
      await mounted.click('Borrar')
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  FakeXhr.sent = []
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  // jsdom has no object URLs. Each one carries the file it shows.
  liveUrls.clear()
  URL.createObjectURL = vi.fn((blob) => {
    const url = `blob:${(blob as Blob).type}`
    liveUrls.add(url)
    return url
  })
  URL.revokeObjectURL = vi.fn((url) => void liveUrls.delete(url))
  vi.mocked(fetchFile).mockImplementation(async (id) => new Blob(['x'], { type: id }))
  vi.mocked(getOwnProfile).mockResolvedValue(withPhoto(OLD))
  vi.mocked(getResumes).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.unstubAllGlobals()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('foto del perfil', () => {
  it('sin foto ofrece subirla y no pide ningún archivo', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue(withPhoto(null))
    const { photo, picker } = await mountPhoto()

    expect(photo().exists()).toBe(false)
    expect(picker('Subir foto').attributes('accept')).toBe('image/jpeg,image/png,image/webp')
    expect(fetchFile).not.toHaveBeenCalled()
  })

  it('con foto la baja con la sesión, la muestra y ofrece cambiarla', async () => {
    const answer = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(answer.promise)
    const { main, photo, picker } = await mountPhoto()

    expect(vi.mocked(fetchFile).mock.calls[0]![0]).toBe(OLD)
    expect(main.get('[role="status"]').text()).toBe('Cargando tu foto')
    expect(photo().exists()).toBe(false)

    answer.resolve(new Blob(['x'], { type: OLD }))
    await flushPromises()
    expect(photo().attributes('src')).toBe(`blob:${OLD}`)
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(picker('Cambiar foto').exists()).toBe(true)
  })

  it('si no carga lo dice, y el resto del perfil funciona', async () => {
    vi.mocked(fetchFile).mockRejectedValue(OFFLINE)
    const { main, photo, picker, button } = await mountPhoto()

    expect(photo().exists()).toBe(false)
    expect(main.text()).toContain('No pudimos cargar tu foto.')
    expect(main.text()).toContain('Rocío Paredes')
    expect(picker('Cambiar foto').exists()).toBe(true)
    expect(button('Editar perfil')).toBeDefined()
  })

  it('si el navegador no puede dibujarla, también lo dice', async () => {
    const { main, photo } = await mountPhoto()

    await photo().trigger('error')

    expect(photo().exists()).toBe(false)
    expect(main.text()).toContain('No pudimos cargar tu foto.')
  })

  it('una cuenta sin perfil todavía no puede subirla', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
    const { main } = await mountPhoto()

    expect(main.find('form').exists()).toBe(true)
    expect(main.find('input[type="file"]').exists()).toBe(false)
  })
})

describe('subir la foto', () => {
  it('muestra el avance, no deja subir otra y al terminar la cambia y avisa', async () => {
    const { main, photo, picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    expect(FakeXhr.last.path).toBe('/candidates/me/photo')
    expect(FakeXhr.last.file).toBe(PNG)
    await FakeXhr.last.progress(45, 100)
    const bar = main.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('45')

    await chooseFile(picker('Subiendo, 45 %'), fakeFile('otra.png', 'image/png'))
    expect(FakeXhr.sent).toHaveLength(1)

    await FakeXhr.last.respond(200, withPhoto(NEW))
    expect(main.find('[role="progressbar"]').exists()).toBe(false)
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos tu foto.' }])
  })

  it('mientras sube, el control no abre la ventana de archivos ni pierde el foco', async () => {
    const { picker } = await mountPhoto()
    picker('Cambiar foto').element.focus()
    await chooseFile(picker('Cambiar foto'), PNG)

    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    picker('Subiendo, 0 %').element.dispatchEvent(click)

    expect(click.defaultPrevented).toBe(true)
    expect(picker('Subiendo, 0 %').attributes('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(picker('Subiendo, 0 %').element)
  })

  it.each([
    ['otro tipo', fakeFile('foto.gif', 'image/gif'), 'La foto tiene que ser JPG, PNG o WebP.'],
    ['muy pesada', fakeFile('foto.png', 'image/png', 3.1), 'La foto puede pesar hasta 3 MB.'],
  ])('revisa el archivo antes de subirlo: %s', async (_case, file, message) => {
    const { main, picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), file)

    expect(FakeXhr.sent).toHaveLength(0)
    const input = picker('Cambiar foto')
    expect(input.attributes('aria-invalid')).toBe('true')
    const [errorId] = input.attributes('aria-describedby')!.split(' ')
    expect(main.get(`[id="${errorId}"]`).text()).toBe(message)
    expect(main.get('[role="alert"]').text()).toBe(message)

    await chooseFile(input, PNG)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(FakeXhr.sent).toHaveLength(1)
  })

  it.each([
    ['de 3 MB justos', fakeFile('foto.webp', 'image/webp', 3)],
    ['que el sistema no reconoce, porque la API decide', fakeFile('foto', '')],
  ])('deja subir una %s', async (_case, file) => {
    const { picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), file)

    expect(FakeXhr.sent).toHaveLength(1)
  })

  it('si falla lo dice junto al control, conserva la foto y deja elegir el mismo archivo', async () => {
    const { main, photo, picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.fail()
    expect(main.get('[role="alert"]').text()).toBe(
      'No sabemos si se guardó tu foto. No pudimos conectar con el servidor.',
    )
    expect(photo().attributes('src')).toBe(`blob:${OLD}`)
    expect(toasts.value).toEqual([])

    await chooseFile(picker('Cambiar foto'), PNG)
    expect(FakeXhr.sent).toHaveLength(2)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    await FakeXhr.last.respond(200, withPhoto(NEW))
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
  })

  it('no pisa los datos que se guardaron mientras subía, ni ellos a la foto', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...withPhoto(OLD), city: 'Rancagua' })
    const { photo, picker, click, submit, value } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    await click('Editar perfil')
    // It ends with the form open, and it left the server before the change of city.
    await FakeXhr.last.respond(200, withPhoto(NEW))
    await submit()

    expect(value('Ubicación')).toBe("Rancagua, O'Higgins, Chile")
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
  })
})

describe('si se pierde la respuesta de la foto', () => {
  it('muestra la que tiene la API, sin tocar el formulario abierto', async () => {
    const { main, photo, picker, click, field } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)
    await click('Editar perfil')
    await field('Ciudad').setValue('Rancagua')
    vi.mocked(getOwnProfile).mockResolvedValue(withPhoto(NEW))

    await FakeXhr.last.fail()
    expect(field('Ciudad').element.value).toBe('Rancagua')
    vi.stubGlobal('confirm', () => true)
    await click('Cancelar')
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
    expect(main.get('[role="alert"]').text()).toContain('No sabemos si se guardó tu foto.')
  })

  it('no pisa con la respuesta a una que se subió después', async () => {
    const late = deferred<CandidateProfile>()
    const { photo, picker } = await mountPhoto()
    vi.mocked(getOwnProfile).mockReturnValueOnce(late.promise)
    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.fail()
    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.respond(200, withPhoto(NEWER))

    late.resolve(withPhoto(NEW))
    await flushPromises()
    expect(photo().attributes('src')).toBe(`blob:${NEWER}`)
  })

  it('si la API la rechazó, no vuelve a pedir el perfil', async () => {
    const { picker } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.respond(415, {})
    expect(getOwnProfile).toHaveBeenCalledTimes(1)
  })
})

describe('la foto subida y la recarga del perfil', () => {
  it('gana a un perfil que ya venía en camino, pero no a uno que se pide después', async () => {
    const { photo, picker, reload } = await mountPhoto()
    const inFlight = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(inFlight.promise)

    await chooseFile(picker('Cambiar foto'), PNG)
    await reload()
    await FakeXhr.last.respond(200, withPhoto(NEW))
    inFlight.resolve(withPhoto(OLD))
    await flushPromises()
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)

    // Changed since then on another device.
    vi.mocked(getOwnProfile).mockResolvedValueOnce(withPhoto(NEWER))
    await reload()
    expect(photo().attributes('src')).toBe(`blob:${NEWER}`)
  })

  it('una subida en curso sobrevive a la recarga, aunque falle y se reintente', async () => {
    const { main, photo, picker, click, reload } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)

    vi.mocked(getOwnProfile).mockRejectedValueOnce(OFFLINE)
    await reload()
    expect(main.text()).toContain('No pudimos cargar tu perfil')
    await click('Reintentar')
    await FakeXhr.last.respond(200, withPhoto(NEW))

    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
  })
})

describe('salir mientras sube la foto', () => {
  it('si falla, lo avisa con un toast', async () => {
    const { picker, leave } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)

    leave()
    await FakeXhr.last.fail()

    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No sabemos si se guardó tu foto. No pudimos conectar con el servidor.',
      },
    ])
  })

  it('si terminó la sesión en que empezó, no avisa', async () => {
    const { picker, leave } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)

    leave()
    startNewSession()
    await FakeXhr.last.fail()

    expect(toasts.value).toEqual([])
  })

  it('si sale bien con otra cuenta ya dentro, tampoco', async () => {
    const { picker, leave } = await mountPhoto()
    await chooseFile(picker('Cambiar foto'), PNG)

    leave()
    startNewSession()
    await FakeXhr.last.respond(200, withPhoto(NEW))

    expect(toasts.value).toEqual([])
  })
})

describe('las URL de la foto', () => {
  it('se liberan al cambiarla y al salir', async () => {
    const { picker, leave } = await mountPhoto()
    expect([...liveUrls]).toEqual([`blob:${OLD}`])

    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.respond(200, withPhoto(NEW))
    expect([...liveUrls]).toEqual([`blob:${NEW}`])

    leave()
    expect([...liveUrls]).toEqual([])
  })

  it('la foto anterior, si llega tarde, no pisa a la nueva ni deja su URL', async () => {
    const late = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValueOnce(late.promise)
    const { photo, picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.respond(200, withPhoto(NEW))
    expect(vi.mocked(fetchFile).mock.calls[0]![1]!.aborted).toBe(true)
    late.resolve(new Blob(['x'], { type: OLD }))
    await flushPromises()

    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
    expect([...liveUrls]).toEqual([`blob:${NEW}`])
  })

  it('si la anterior falla mientras baja la nueva, no la da por fallida', async () => {
    const late = deferred<Blob>()
    const next = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValueOnce(late.promise).mockReturnValueOnce(next.promise)
    const { main, photo, picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    await FakeXhr.last.respond(200, withPhoto(NEW))
    late.reject(OFFLINE)
    await flushPromises()
    expect(main.text()).not.toContain('No pudimos cargar tu foto.')

    next.resolve(new Blob(['x'], { type: NEW }))
    await flushPromises()
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
  })

  it('si llega después de salir, no crea ninguna', async () => {
    const late = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValueOnce(late.promise)
    const { leave } = await mountPhoto()

    leave()
    late.resolve(new Blob(['x'], { type: OLD }))
    await flushPromises()

    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })
})

describe('tomar la foto en la app', () => {
  // More than the API accepts, as a phone camera gives it.
  const shot = fakeFile('JPEG_1.jpg', 'image/jpeg', 6)
  const small = fakeFile('JPEG_1.jpg', 'image/jpeg')

  it('en el navegador no aparece', async () => {
    vi.mocked(isNative).mockReturnValue(false)
    const { main } = await mountPhoto()
    expect(main.text()).not.toContain('Tomar foto')
    expect(main.find('input[capture]').exists()).toBe(false)
  })

  it('abre la cámara y sube la foto achicada', async () => {
    vi.mocked(isNative).mockReturnValue(true)
    vi.mocked(shrinkPhoto).mockResolvedValue(small)
    const { photo, picker } = await mountPhoto()
    const camera = picker('Tomar foto')
    expect(camera.attributes('accept')).toBe('image/*')
    expect(camera.attributes('capture')).toBeDefined()

    await chooseFile(camera, shot)
    expect(shrinkPhoto).toHaveBeenCalledWith(shot)
    expect(FakeXhr.last.file).toBe(small)

    await FakeXhr.last.respond(200, withPhoto(NEW))
    expect(photo().attributes('src')).toBe(`blob:${NEW}`)
  })

  it.each(['sube', 'falla'])('si %s, el foco sigue en la tarjeta', async (how) => {
    vi.mocked(isNative).mockReturnValue(true)
    vi.mocked(shrinkPhoto).mockResolvedValue(small)
    const { picker } = await mountPhoto()
    picker('Tomar foto').element.focus()

    await chooseFile(picker('Tomar foto'), shot)
    expect(document.activeElement).toBe(picker('Subiendo, 0 %').element)

    if (how === 'sube') await FakeXhr.last.respond(200, withPhoto(NEW))
    else await FakeXhr.last.fail()
    expect(document.activeElement).toBe(picker('Cambiar foto').element)
  })

  it('si movió el foco mientras la achicaba, no se lo quita', async () => {
    vi.mocked(isNative).mockReturnValue(true)
    const shrunk = deferred<File>()
    vi.mocked(shrinkPhoto).mockReturnValue(shrunk.promise)
    const { picker, button } = await mountPhoto()
    picker('Tomar foto').element.focus()
    await chooseFile(picker('Tomar foto'), shot)
    const edit = button('Editar perfil')!.element
    edit.focus()

    shrunk.resolve(small)
    await flushPromises()
    expect(FakeXhr.sent).toHaveLength(1)
    expect(document.activeElement).toBe(edit)
  })

  it('una foto de la galería se achica solo si pesa más de lo que acepta la API', async () => {
    vi.mocked(isNative).mockReturnValue(true)
    vi.mocked(shrinkPhoto).mockResolvedValue(small)
    const { picker } = await mountPhoto()

    await chooseFile(picker('Cambiar foto'), PNG)
    expect(shrinkPhoto).not.toHaveBeenCalled()
    expect(FakeXhr.last.file).toBe(PNG)
    await FakeXhr.last.respond(200, withPhoto(NEW))

    await chooseFile(picker('Cambiar foto'), shot)
    expect(shrinkPhoto).toHaveBeenCalledWith(shot)
    expect(FakeXhr.last.file).toBe(small)
  })

  it.each([
    ['cerró sesión', () => startNewSession()],
    ['salió de la pantalla', (leave: () => void) => leave()],
  ])('no la sube si mientras la achicaba %s', async (_case, act) => {
    vi.mocked(isNative).mockReturnValue(true)
    const shrunk = deferred<File>()
    vi.mocked(shrinkPhoto).mockReturnValue(shrunk.promise)
    const { picker, leave } = await mountPhoto()

    await chooseFile(picker('Tomar foto'), shot)
    act(leave)
    shrunk.resolve(small)
    await flushPromises()
    expect(FakeXhr.sent).toHaveLength(0)
  })
})
