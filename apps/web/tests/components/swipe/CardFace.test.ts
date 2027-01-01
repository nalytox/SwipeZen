import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CardFace from '../../../src/components/swipe/CardFace.vue'

function mountFace(props: Record<string, unknown> = {}, slots = {}) {
  return mount(CardFace, {
    attachTo: document.body,
    props: { title: 'Analista de datos', ...props },
    slots,
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

const LARGE = '[--title:2.875rem]'
const MEDIUM = '[--title:2.375rem]'
const SMALL = '[--title:1.875rem]'
const SMALLEST = '[--title:1.5rem]'

const sizeOf = (title: Element) =>
  [LARGE, MEDIUM, SMALL, SMALLEST].find((name) => title.classList.contains(name))!
const titleClass = (wrapper: ReturnType<typeof mountFace>) => sizeOf(wrapper.get('h2').element)

// jsdom has no layout, so the heights are given: the room there is, and what the card needs with the
// title at each size.
function stubHeights(room: { height: number }, needed: Record<string, number>) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => room.height)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.tagName === 'ARTICLE' ? needed[sizeOf(this.querySelector('h2')!)]! : 0
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fonts')
  document.body.innerHTML = ''
})

describe('CardFace', () => {
  it('va en el orden de la lámina: quién, título, datos, resumen, el resto y el detalle', () => {
    const wrapper = mountFace(
      { eyebrow: 'Faro Austral', summary: 'Medirás tiempos.', to: '/detalle' },
      { default: '<p>Desde USD 1.200</p>', after: '<p>Puerto Lumen</p>' },
    )

    expect(wrapper.findAll('p, h2, a').map((item) => item.text())).toEqual([
      'Faro Austral',
      'Analista de datos',
      'Desde USD 1.200',
      'Medirás tiempos.',
      'Puerto Lumen',
      'Ver detalle',
    ])
  })

  it('el enlace al detalle dice de qué es', () => {
    const link = mountFace({ to: '/detalle' }).getComponent(RouterLinkStub)

    expect(link.props('to')).toBe('/detalle')
    expect(link.attributes('aria-label')).toBe('Ver detalle de Analista de datos')
  })

  it('sin quién, resumen ni enlace muestra solo el título', () => {
    const wrapper = mountFace({ eyebrow: null, summary: null })

    expect(wrapper.text()).toBe('Analista de datos')
    expect(wrapper.findAll('p')).toHaveLength(0)
  })

  it.each([
    ['Analista de datos', LARGE],
    ['Desarrolladora web', MEDIUM],
    ['Jefa de telecomunicaciones', SMALL],
  ])('"%s" parte en su tamaño', async (title, size) => {
    const wrapper = mountFace({ title })
    await flushPromises()

    expect(titleClass(wrapper)).toBe(size)
  })

  it.each([
    ['cabe', 372, LARGE],
    ['cabe un paso más abajo', 332, MEDIUM],
    ['cabe dos pasos más abajo', 316, SMALL],
    ['no cabe de ninguna forma', 200, SMALLEST],
  ])('si todo %s, el título queda en ese tamaño', async (_case, height, size) => {
    stubHeights({ height }, { [LARGE]: 372, [MEDIUM]: 332, [SMALL]: 316, [SMALLEST]: 303 })
    const wrapper = mountFace()
    await flushPromises()

    expect(titleClass(wrapper)).toBe(size)
  })

  it.each([
    ['a dos líneas', 303, '[&>p]:line-clamp-2', '4'],
    ['a una', 275, '[&>p]:line-clamp-1', '4'],
    ['a una, y el título a dos', 250, '[&>p]:line-clamp-1', '2'],
  ])(
    'si con el título más chico no cabe, los textos se cortan %s',
    async (_case, room, cut, max) => {
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(room)
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        if (this.classList.contains('[&>p]:line-clamp-2')) return 300
        return this.classList.contains('[&>p]:line-clamp-1') ? 270 : 400
      })
      const wrapper = mountFace()
      await flushPromises()

      expect(titleClass(wrapper)).toBe(SMALLEST)
      expect(wrapper.get('article').classes()).toContain(cut)
      expect(wrapper.get('h2').element.style.getPropertyValue('--max-lines')).toBe(max)
    },
  )

  it('el resumen se corta con puntos suspensivos en la última línea que cabe', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(47)
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      lineHeight: '23.2px',
    } as CSSStyleDeclaration)
    const wrapper = mountFace({ summary: 'Medirás tiempos de entrega y armarás tableros.' })
    await flushPromises()

    const summary = wrapper.findAll('p').at(-1)!.element as HTMLElement
    expect(summary.style.getPropertyValue('--lines')).toBe('2')
  })

  it('cuando llega la letra vuelve a medir', async () => {
    let arrive = () => {}
    const ready = new Promise<void>((resolve) => (arrive = resolve))
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } })
    const needed = { [LARGE]: 332, [MEDIUM]: 332, [SMALL]: 316 }
    stubHeights({ height: 332 }, needed)
    const wrapper = mountFace()
    await flushPromises()
    expect(titleClass(wrapper)).toBe(LARGE)

    // The real font is wider than the one it replaces.
    needed[LARGE] = 372
    arrive()
    await flushPromises()

    expect(titleClass(wrapper)).toBe(MEDIUM)
  })

  it('al agrandar la ventana, el título recupera su tamaño', async () => {
    const room = { height: 332 }
    stubHeights(room, { [LARGE]: 372, [MEDIUM]: 332 })
    const wrapper = mountFace()
    await flushPromises()
    expect(titleClass(wrapper)).toBe(MEDIUM)

    room.height = 431
    window.dispatchEvent(new Event('resize'))
    await flushPromises()

    expect(titleClass(wrapper)).toBe(LARGE)
  })

  it.each([
    ['de cuatro líneas deja aire para las colas de la última', 4, true],
    ['más largo no lo deja: se asomaría la quinta', 5, false],
  ])('un título %s', async (_case, count, hasRoom) => {
    const lines = Array.from({ length: count }, () => new DOMRect())
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(
      Object.assign(lines, { item: (index: number) => lines[index] ?? null }),
    )
    const wrapper = mountFace()
    await flushPromises()

    expect(wrapper.get('h2').classes('pb-[0.08em]')).toBe(hasRoom)
  })
})
