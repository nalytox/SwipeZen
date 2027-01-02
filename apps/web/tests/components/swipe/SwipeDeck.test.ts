import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, reactive } from 'vue'
import SwipeDeck from '../../../src/components/swipe/SwipeDeck.vue'

type Item = { id: string; title: string }

const items: Item[] = [
  { id: 'a', title: 'Primera' },
  { id: 'b', title: 'Segunda' },
]

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

function mountDeck(props: Record<string, unknown> = {}) {
  return mount(SwipeDeck, {
    attachTo: document.body,
    props: { items, label: 'Ofertas', ...props },
    slots: {
      card: `<template #card="{ item }"><p class="card-title">{{ item.title }}</p></template>`,
      empty: '<p class="empty">Sin más</p>',
    },
  })
}

function topCard(wrapper: ReturnType<typeof mountDeck>) {
  return wrapper.get('[data-swipe-card]')
}

beforeEach(() => {
  // Half a second between clicks: one that comes sooner does not count.
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 500))
  stubReducedMotion(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('SwipeDeck', () => {
  it('muestra solo la primera tarjeta: la siguiente no se asoma', () => {
    const wrapper = mountDeck()

    expect(wrapper.findAll('.card-title').map((t) => t.text())).toEqual(['Primera'])
  })

  it('los botones dicen "Descartar" y "Me interesa" si la pantalla no dice otra cosa', () => {
    const wrapper = mountDeck()

    expect(wrapper.findAll('button').map((b) => b.text())).toEqual(['Descartar', 'Me interesa'])
  })

  it('el botón de aceptar emite swipe-right con el primer ítem y muestra el segundo', async () => {
    const wrapper = mountDeck()

    await wrapper.get('[data-decision="accept"]').trigger('click')

    expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
    expect(topCard(wrapper).text()).toContain('Segunda')
  })

  it('el botón de descartar emite swipe-left con el ítem de arriba', async () => {
    const wrapper = mountDeck()

    await wrapper.get('[data-decision="reject"]').trigger('click')

    expect(wrapper.emitted('swipe-left')).toEqual([[items[0]]])
    expect(wrapper.emitted('swipe-right')).toBeUndefined()
  })

  it('al acabarse emite empty y muestra el estado vacío', async () => {
    const wrapper = mountDeck()

    await wrapper.get('[data-decision="accept"]').trigger('click')
    await wrapper.get('[data-decision="reject"]').trigger('click')

    expect(wrapper.emitted('empty')).toHaveLength(1)
    expect(wrapper.find('[data-swipe-card]').exists()).toBe(false)
    expect(wrapper.get('.empty').text()).toBe('Sin más')
  })

  it('con items vacío muestra el slot empty', () => {
    const wrapper = mountDeck({ items: [] })

    expect(wrapper.find('.empty').exists()).toBe(true)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('permite cambiar las etiquetas de los botones', async () => {
    const wrapper = mountDeck({ acceptLabel: 'Aceptar', rejectLabel: 'Rechazar' })

    await wrapper.get('[data-decision="reject"]').trigger('click')

    expect(wrapper.emitted('swipe-left')).toEqual([[items[0]]])
    expect(wrapper.get('[data-decision="accept"]').text()).toBe('Aceptar')
  })

  it('con el teclado deja el foco en la nueva tarjeta de arriba', async () => {
    const wrapper = mountDeck()
    const first = topCard(wrapper)
    ;(first.element as HTMLElement).focus()

    await first.trigger('keydown', { key: 'ArrowRight' })
    await nextTick()

    expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
    expect(document.activeElement).toBe(topCard(wrapper).element)
    expect(topCard(wrapper).text()).toContain('Segunda')
  })

  it('expone focus para enfocar la tarjeta de arriba', () => {
    const wrapper = mountDeck()

    wrapper.vm.focus()

    expect(document.activeElement).toBe(topCard(wrapper).element)
  })

  it('no repite una tarjeta ya decidida cuando llega un arreglo nuevo con los mismos ítems', async () => {
    const wrapper = mountDeck()
    await wrapper.get('[data-decision="accept"]').trigger('click')

    await wrapper.setProps({ items: [...items] })

    expect(topCard(wrapper).text()).toContain('Segunda')
  })

  it('conserva la posición cuando se agregan ítems al final', async () => {
    const wrapper = mountDeck()
    await wrapper.get('[data-decision="accept"]').trigger('click')

    await wrapper.setProps({ items: [...items, { id: 'c', title: 'Tercera' }] })

    expect(topCard(wrapper).text()).toContain('Segunda')
  })

  it('al agotarse, mostrar ítems agregados al final sigue desde el primero nuevo', async () => {
    const wrapper = mountDeck()
    await wrapper.get('[data-decision="accept"]').trigger('click')
    await wrapper.get('[data-decision="accept"]').trigger('click')

    await wrapper.setProps({ items: [...items, { id: 'c', title: 'Tercera' }] })

    expect(topCard(wrapper).text()).toContain('Tercera')
  })

  it('vuelve al inicio cuando la lista se reemplaza por otra distinta', async () => {
    const wrapper = mountDeck()
    await wrapper.get('[data-decision="accept"]').trigger('click')

    const other: Item[] = [
      { id: 'x', title: 'Otra' },
      { id: 'y', title: 'Más' },
    ]
    await wrapper.setProps({ items: other })

    expect(topCard(wrapper).text()).toContain('Otra')
  })

  it('con animación, emite al decidir y cambia de tarjeta al terminar la salida', async () => {
    stubReducedMotion(false)
    vi.useFakeTimers()
    const wrapper = mountDeck()

    await wrapper.get('[data-decision="accept"]').trigger('click')
    expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
    await vi.advanceTimersByTimeAsync(839)
    expect(wrapper.findAll('.card-title').map((t) => t.text())).toEqual(['Primera'])
    expect(topCard(wrapper).attributes('style')).toContain('opacity: 0')

    await vi.advanceTimersByTimeAsync(1)

    expect(wrapper.emitted('swipe-right')).toHaveLength(1)
    expect(wrapper.findAll('.card-title').map((t) => t.text())).toEqual(['Segunda'])
  })

  it('decidir de nuevo antes de que cambie la tarjeta no decide sobre la siguiente', async () => {
    stubReducedMotion(false)
    vi.useFakeTimers()
    const wrapper = mountDeck()

    await wrapper.get('[data-decision="accept"]').trigger('click')
    await wrapper.get('[data-decision="accept"]').trigger('click')
    await wrapper.get('[data-decision="reject"]').trigger('click')
    await topCard(wrapper).trigger('keydown', { key: 'ArrowRight' })
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
    expect(wrapper.emitted('swipe-left')).toBeUndefined()
    expect(topCard(wrapper).text()).toContain('Segunda')
  })

  it('salir de la pantalla durante la animación no pierde la decisión', async () => {
    stubReducedMotion(false)
    vi.useFakeTimers()
    const onSwipeRight = vi.fn()
    const wrapper = mountDeck({ onSwipeRight })

    await wrapper.get('[data-decision="accept"]').trigger('click')
    wrapper.unmount()
    await vi.runAllTimersAsync()

    expect(onSwipeRight).toHaveBeenCalledExactlyOnceWith(items[0])
  })

  it('mantener Enter apretado en un botón decide una sola vez', async () => {
    const wrapper = mountDeck()
    const accept = wrapper.get('[data-decision="accept"]').element

    const press = (repeat: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true })
      accept.dispatchEvent(event)
      return event.defaultPrevented
    }

    expect(press(false)).toBe(false)
    expect(press(true)).toBe(true)
  })

  describe('un doble clic', () => {
    let now = 0
    beforeEach(() => {
      now = 10_000
      vi.spyOn(performance, 'now').mockImplementation(() => now)
    })

    const click = (wrapper: VueWrapper, selector: string) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      // Like trigger(): Vue skips an event sent in the same millisecond its listener was added.
      Object.assign(event, { _vts: Date.now() + 1 })
      wrapper.get(selector).element.dispatchEvent(event)
      return event
    }

    it.each([
      ['reject', 'swipe-left'],
      ['accept', 'swipe-right'],
    ])('en %s no decide también sobre la siguiente', async (decision, name) => {
      const wrapper = mountDeck()
      const button = `[data-decision="${decision}"]`

      click(wrapper, button)
      await nextTick()
      expect(topCard(wrapper).text()).toContain('Segunda')
      now += 499
      click(wrapper, button)
      expect(wrapper.emitted(name)).toEqual([[items[0]]])

      now += 1
      click(wrapper, button)
      expect(wrapper.emitted(name)).toEqual([[items[0]], [items[1]]])
    })

    it('sobre la última no toca lo que aparece en su lugar', async () => {
      const onAction = vi.fn()
      const wrapper = mount(SwipeDeck, {
        attachTo: document.body,
        props: { items: [items[0]!], label: 'Ofertas' },
        slots: { card: '<p>Oferta</p>', empty: () => h('a', { href: '#x', onClick: onAction }) },
      })
      click(wrapper, '[data-decision="reject"]')
      await nextTick()

      expect(click(wrapper, 'a').defaultPrevented).toBe(true)
      expect(onAction).not.toHaveBeenCalled()

      now += 500
      click(wrapper, 'a')
      expect(onAction).toHaveBeenCalledOnce()
    })

    it('no decide sobre una tarjeta que vuelve cuando ya no quedaba ninguna', async () => {
      const wrapper = mountDeck({ items: [items[0]!] })
      click(wrapper, '[data-decision="reject"]')
      await nextTick()
      now += 5000
      wrapper.vm.restore('a')
      await nextTick()

      click(wrapper, '[data-decision="reject"]')
      expect(wrapper.emitted('swipe-left')).toHaveLength(1)

      now += 500
      click(wrapper, '[data-decision="reject"]')
      expect(wrapper.emitted('swipe-left')).toHaveLength(2)
    })

    it('las flechas seguidas sí deciden, una por tarjeta', async () => {
      const wrapper = mountDeck()
      await topCard(wrapper).trigger('keydown', { key: 'ArrowLeft' })
      await topCard(wrapper).trigger('keydown', { key: 'ArrowLeft' })

      expect(wrapper.emitted('swipe-left')).toEqual([[items[0]], [items[1]]])
    })

    it('la primera tarjeta que carga se puede decidir de inmediato', async () => {
      const wrapper = mountDeck({ items: [] })
      await wrapper.setProps({ items })
      click(wrapper, '[data-decision="reject"]')

      expect(wrapper.emitted('swipe-left')).toHaveLength(1)
    })
  })

  describe('cuando la pantalla cambia la lista', () => {
    const four: Item[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: `Tarjeta ${id}` }))

    // The list is reactive, like the one a screen keeps in a ref, so in-place changes count too.
    function mountList(onDecision: (list: Item[], item: Item) => void = () => {}) {
      const list = reactive<Item[]>([...four])
      const decisions: string[] = []
      const wrapper = mountDeck({
        items: list,
        onSwipeRight: (item: Item) => {
          decisions.push(item.id)
          onDecision(list, item)
        },
      })
      const accept = () => wrapper.get('[data-decision="accept"]').trigger('click')
      return { wrapper, list, decisions, accept }
    }

    it('quitar la tarjeta con splice no salta ninguna', async () => {
      const { wrapper, decisions, accept } = mountList((list, item) => {
        list.splice(list.indexOf(item), 1)
      })

      for (let i = 0; i < 4; i++) await accept()

      expect(decisions).toEqual(['a', 'b', 'c', 'd'])
      expect(wrapper.find('.empty').exists()).toBe(true)
    })

    it('filtrar la lista cuando responde la API no repite tarjetas ya decididas', async () => {
      const { wrapper, list, decisions, accept } = mountList()

      await accept()
      await accept()
      // The answer for "a" arrives when "b" is already decided but still in the list.
      await wrapper.setProps({ items: list.filter((item) => item.id !== 'a') })

      expect(topCard(wrapper).text()).toContain('Tarjeta c')
      await accept()
      expect(decisions).toEqual(['a', 'b', 'c'])
    })

    it('restore(id) devuelve una tarjeta cuya decisión no se pudo guardar', async () => {
      const { wrapper, decisions, accept } = mountList()
      await accept()

      wrapper.vm.restore('a')
      await nextTick()

      expect(topCard(wrapper).text()).toContain('Tarjeta a')
      await accept()
      expect(decisions).toEqual(['a', 'a'])
      expect(topCard(wrapper).text()).toContain('Tarjeta b')
    })

    it('restore(id) deja el foco del teclado en la tarjeta que vuelve', async () => {
      const { wrapper, decisions } = mountList()
      ;(topCard(wrapper).element as HTMLElement).focus()
      await topCard(wrapper).trigger('keydown', { key: 'ArrowRight' })
      await nextTick()
      expect(document.activeElement).toBe(topCard(wrapper).element)

      wrapper.vm.restore('a')
      await nextTick()
      await nextTick()

      expect(topCard(wrapper).text()).toContain('Tarjeta a')
      expect(document.activeElement).toBe(topCard(wrapper).element)
      expect(decisions).toEqual(['a'])
    })

    it('una tarjeta quitada y repuesta vuelve a mostrarse', async () => {
      const { wrapper, list, accept } = mountList((items, item) => {
        items.splice(items.indexOf(item), 1)
      })
      await accept()
      expect(topCard(wrapper).text()).toContain('Tarjeta b')

      list.unshift(four[0]!)
      await nextTick()

      expect(topCard(wrapper).text()).toContain('Tarjeta a')
    })

    it('una tarjeta repuesta durante su animación queda visible y se puede decidir', async () => {
      stubReducedMotion(false)
      vi.useFakeTimers()
      const { wrapper, decisions, accept } = mountList()
      await accept()

      wrapper.vm.restore('a')
      await vi.runAllTimersAsync()

      expect(topCard(wrapper).text()).toContain('Tarjeta a')
      expect(topCard(wrapper).attributes('style')).not.toContain('opacity')
      await accept()
      expect(decisions).toEqual(['a', 'a'])
    })
  })

  it('la tarjeta tiene un nombre accesible basado en el del mazo', () => {
    const wrapper = mountDeck()

    expect(topCard(wrapper).attributes('role')).toBe('group')
    expect(topCard(wrapper).attributes('aria-label')).toBe('Ofertas: tarjeta actual')
  })

  describe('el lector de pantalla sabe qué tarjeta viene', () => {
    function mountTitled(titles = ['Primera', 'Segunda']) {
      const wrapper = mount(SwipeDeck, {
        attachTo: document.body,
        props: { items: titles.map((title, i) => ({ id: String(i), title })), label: 'Ofertas' },
        slots: {
          card: `<template #card="{ item }"><h2>{{ item.title }}</h2></template>`,
          empty: '<p>Sin más</p>',
        },
      })
      return {
        wrapper,
        live: () => wrapper.get('[aria-live="polite"]').text(),
        description: () =>
          document.getElementById(topCard(wrapper).attributes('aria-describedby')!)!.textContent,
      }
    }

    const OTHER: Item = { id: 'otra', title: 'Otra' }

    it('al decidir con el botón, lo anuncia', async () => {
      const { wrapper, live } = mountTitled()
      expect(live()).toBe('')

      await wrapper.findAll('button')[1]!.trigger('click')
      await flushPromises()
      expect(live()).toBe('Tarjeta actual: Segunda')

      await wrapper.findAll('button')[1]!.trigger('click')
      await flushPromises()
      expect(live()).toBe('')
    })

    it('con las flechas lo dice la tarjeta que recibe el foco, sin repetirlo', async () => {
      const { wrapper, live, description } = mountTitled()
      await nextTick()
      expect(description()).toMatch(/^\s*Primera\. Arrastra la tarjeta/)

      const card = topCard(wrapper)
      ;(card.element as HTMLElement).focus()
      await card.trigger('keydown', { key: 'ArrowRight' })
      await flushPromises()
      expect(document.activeElement).toBe(topCard(wrapper).element)
      expect(description()).toMatch(/^\s*Segunda\. Arrastra la tarjeta/)
      expect(live()).toBe('')
    })

    it('sin haber decidido nada, un cambio de la lista no se anuncia', async () => {
      const { wrapper, live } = mountTitled()
      await wrapper.setProps({ items: [OTHER] })
      await flushPromises()
      expect(topCard(wrapper).text()).toBe('Otra')
      expect(live()).toBe('')
    })

    it('si la lista cambia con el foco en la tarjeta, no queda el anuncio anterior', async () => {
      const { wrapper, live } = mountTitled()
      await wrapper.findAll('button')[0]!.trigger('click')
      await flushPromises()
      expect(live()).toBe('Tarjeta actual: Segunda')

      ;(topCard(wrapper).element as HTMLElement).focus()
      await wrapper.setProps({ items: [OTHER] })
      await flushPromises()
      expect(live()).toBe('')
    })

    it('dos tarjetas con el mismo título se anuncian las dos', async () => {
      const { wrapper, live } = mountTitled(['Cajera', 'Garzón', 'Garzón'])
      await wrapper.findAll('button')[0]!.trigger('click')
      await flushPromises()
      const heard: string[] = []
      const observer = new MutationObserver(() => heard.push(live()))
      observer.observe(wrapper.get('[aria-live="polite"]').element, {
        childList: true,
        characterData: true,
        subtree: true,
      })

      await wrapper.findAll('button')[0]!.trigger('click')
      await flushPromises()
      observer.disconnect()
      expect(heard.at(-1)).toBe('Tarjeta actual: Garzón')
    })
  })

  describe('flechas con el foco en cualquier parte del mazo', () => {
    function mountWithContent() {
      // Vue skips a bubbling event sent in the same millisecond its listener was added, and a test is
      // fast enough for that. Mounting one second in the past keeps them apart.
      const now = Date.now()
      vi.useFakeTimers({ toFake: ['Date'], now: now - 1000 })
      const wrapper = mount(SwipeDeck, {
        attachTo: document.body,
        props: { items, label: 'Ofertas' },
        slots: {
          card: `<template #card="{ item }">
            <p class="card-title">{{ item.title }}</p>
            <div class="scroll" tabindex="0">Descripción</div>
            <a href="#detalle"><span class="link-text">Ver</span></a>
            <button class="inner">Guardar</button>
            <input class="text" /><textarea /><select /><input type="radio" />
            <div contenteditable="true"><span class="editable">Nota</span></div>
          </template>`,
        },
      })
      vi.setSystemTime(now)
      return wrapper
    }

    function press(wrapper: VueWrapper, selector: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
        ...init,
      })
      wrapper.get(selector).element.dispatchEvent(event)
      return event
    }

    it.each([
      ['el botón de aceptar', '[data-decision="accept"]'],
      ['el botón de descartar', '[data-decision="reject"]'],
      ['contenido sin controles', '[data-swipe-card] .scroll'],
    ])('desde %s decide la dirección de la flecha, una sola vez', (_case, selector) => {
      const wrapper = mountWithContent()

      const event = press(wrapper, selector)

      expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
      expect(wrapper.emitted('swipe-left')).toBeUndefined()
      expect(event.defaultPrevented).toBe(true)
    })

    it('desde la tarjeta decide una sola vez por evento', () => {
      const wrapper = mountWithContent()

      press(wrapper, '[data-swipe-card]')

      expect(wrapper.emitted('swipe-right')).toEqual([[items[0]]])
    })

    it('desde un botón conserva el foco para seguir decidiendo', async () => {
      const wrapper = mountWithContent()
      const accept = wrapper.get('[data-decision="accept"]').element as HTMLElement
      accept.focus()

      press(wrapper, '[data-decision="accept"]', { key: 'ArrowLeft' })
      await nextTick()
      await nextTick()

      expect(wrapper.emitted('swipe-left')).toEqual([[items[0]]])
      expect(document.activeElement).toBe(accept)
    })

    it.each(['.link-text', '.inner', '.text', 'textarea', 'select', '[type="radio"]', '.editable'])(
      'desde %s dentro de la tarjeta no decide ni bloquea la flecha',
      (selector) => {
        const wrapper = mountWithContent()

        const event = press(wrapper, `[data-swipe-card] ${selector}`)

        expect(wrapper.emitted('swipe-right')).toBeUndefined()
        expect(event.defaultPrevented).toBe(false)
      },
    )

    it.each([{ repeat: true }, { ctrlKey: true }, { key: 'ArrowUp' }])(
      'desde un botón ignora %o',
      (init) => {
        const wrapper = mountWithContent()

        press(wrapper, '[data-decision="accept"]', init)

        expect(wrapper.emitted('swipe-right')).toBeUndefined()
      },
    )
  })
})
