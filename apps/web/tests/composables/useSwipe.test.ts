import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, useTemplateRef } from 'vue'
import { useSwipe, type SwipeDirection } from '../../src/composables/useSwipe'

function mountSwipe(threshold?: number) {
  const onSwipe = vi.fn<(dir: SwipeDirection) => void>()
  let api: ReturnType<typeof useSwipe> | undefined

  const Harness = defineComponent({
    setup() {
      const target = useTemplateRef<HTMLElement>('target')
      api = useSwipe(target, { threshold, onSwipe })
      return () => h('div', { ref: 'target', tabindex: 0 }, [h('a', { href: '#detalle' }, 'Ver')])
    },
  })

  const wrapper = mount(Harness, { attachTo: document.body })
  if (!api) throw new Error('useSwipe no se inicializó')
  return { wrapper, el: wrapper.element as HTMLElement, onSwipe, swipe: api }
}

function pointer(el: HTMLElement, type: string, clientX: number, clientY = 0) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX, clientY }))
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('useSwipe', () => {
  it('un arrastre de 150 px a la derecha llama onSwipe("right")', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 10)
    pointer(el, 'pointermove', 160)
    expect(swipe.isDragging.value).toBe(true)
    expect(swipe.offsetX.value).toBe(150)
    pointer(el, 'pointerup', 160)

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right')
    expect(swipe.isDragging.value).toBe(false)
  })

  it('un arrastre de 60 px no llama y deja offsetX en 0', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 100)
    pointer(el, 'pointermove', 40)
    expect(swipe.offsetX.value).toBe(-60)
    pointer(el, 'pointerup', 40)

    expect(onSwipe).not.toHaveBeenCalled()
    expect(swipe.offsetX.value).toBe(0)
  })

  it('pointercancel a mitad de camino no llama y vuelve a 0', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 0)
    pointer(el, 'pointermove', 140)
    pointer(el, 'pointercancel', 140)
    pointer(el, 'pointerup', 140)

    expect(onSwipe).not.toHaveBeenCalled()
    expect(swipe.offsetX.value).toBe(0)
    expect(swipe.isDragging.value).toBe(false)
  })

  it('solo cuenta el eje horizontal', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 0, 0)
    pointer(el, 'pointermove', 20, 300)
    expect(swipe.offsetX.value).toBe(20)
    pointer(el, 'pointerup', 20, 300)

    expect(onSwipe).not.toHaveBeenCalled()
  })

  it('decide desde los 92 px, y antes de soltar ya dice qué decidiría', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 200)
    pointer(el, 'pointermove', 291)
    expect(swipe.pull.value).toBeNull()
    pointer(el, 'pointermove', 292)
    expect(swipe.pull.value).toBe('right')
    pointer(el, 'pointermove', 108)
    expect(swipe.pull.value).toBe('left')
    pointer(el, 'pointermove', 109)
    expect(swipe.pull.value).toBeNull()
    pointer(el, 'pointerup', 109)
    expect(onSwipe).not.toHaveBeenCalled()

    pointer(el, 'pointerdown', 200)
    pointer(el, 'pointermove', 108)
    pointer(el, 'pointerup', 108)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left')
    expect(swipe.pull.value).toBeNull()
  })

  it('respeta un umbral propio', async () => {
    const { el, onSwipe } = mountSwipe(40)
    await nextTick()

    pointer(el, 'pointerdown', 100)
    pointer(el, 'pointermove', 55)
    pointer(el, 'pointerup', 55)

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left')
  })

  it('captura el puntero recién cuando empieza el arrastre, para no quitarle el clic a un enlace', async () => {
    const { el, swipe } = mountSwipe()
    await nextTick()
    const capture = vi.spyOn(el, 'setPointerCapture').mockImplementation(() => {})

    pointer(el, 'pointerdown', 0)
    pointer(el, 'pointermove', 5)
    expect(capture).not.toHaveBeenCalled()
    expect(swipe.isDragging.value).toBe(false)
    expect(swipe.offsetX.value).toBe(0)

    pointer(el, 'pointermove', 12)
    pointer(el, 'pointermove', 40)
    expect(capture).toHaveBeenCalledExactlyOnceWith(1)
    expect(swipe.offsetX.value).toBe(40)
  })

  it('deja al navegador el scroll vertical y ampliar con dos dedos', async () => {
    const { el } = mountSwipe()
    await nextTick()

    expect(el.style.touchAction).toBe('pan-y pinch-zoom')
  })

  it('un segundo dedo cancela el arrastre, también fuera de la tarjeta', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()
    const finger = (pointerId: number, type: string, clientX: number, on: HTMLElement = el) =>
      on.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === 1,
          clientX,
        }),
      )

    for (const place of [el, document.body]) {
      finger(1, 'pointerdown', 200)
      finger(1, 'pointermove', 150)
      finger(2, 'pointerdown', 220, place)
      expect(swipe.offsetX.value).toBe(0)
      finger(1, 'pointermove', 50)
      finger(2, 'pointermove', 380, place)
      finger(2, 'pointerup', 380, place)
      // It tries again with the first one still down.
      finger(3, 'pointerdown', 220)
      finger(3, 'pointermove', 380)
      finger(3, 'pointerup', 380)
      finger(1, 'pointerup', 50)
    }
    expect(onSwipe).not.toHaveBeenCalled()

    finger(1, 'pointerdown', 200)
    finger(1, 'pointerup', 50)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left')
  })

  it('con la página ampliada el dedo la mueve, y al volver a su tamaño decide', async () => {
    const viewport = Object.assign(new EventTarget(), { scale: 2 })
    vi.stubGlobal('visualViewport', viewport)
    const { el, onSwipe, wrapper } = mountSwipe()
    await nextTick()
    const drag = (pointerType: string) => {
      for (const [type, clientX] of [
        ['pointerdown', 10],
        ['pointermove', 160],
        ['pointerup', 160],
      ] as const)
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            pointerType,
            isPrimary: true,
            buttons: 1,
            clientX,
          }),
        )
    }

    expect(el.style.touchAction).toBe('manipulation')
    drag('touch')
    expect(onSwipe).not.toHaveBeenCalled()
    // A mouse does not move the page, so it still decides.
    drag('mouse')
    expect(onSwipe).toHaveBeenCalledTimes(1)

    viewport.scale = 1
    viewport.dispatchEvent(new Event('resize'))
    expect(el.style.touchAction).toBe('pan-y pinch-zoom')
    drag('touch')
    expect(onSwipe).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    viewport.scale = 2
    viewport.dispatchEvent(new Event('resize'))
    expect(el.style.touchAction).toBe('pan-y pinch-zoom')
  })

  it('soltar fuera de la tarjeta antes de capturar no deja el arrastre trabado', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()

    pointer(el, 'pointerdown', 0)
    pointer(document.body, 'pointerup', 3)
    pointer(document.body, 'pointermove', 200)
    pointer(document.body, 'pointerup', 200)
    expect(onSwipe).not.toHaveBeenCalled()

    pointer(el, 'pointerdown', 0)
    pointer(document.body, 'pointermove', 150)
    pointer(document.body, 'pointerup', 150)
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right')
  })

  it('sigue arrastrando si el navegador rechaza la captura del puntero', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()
    vi.spyOn(el, 'setPointerCapture').mockImplementation(() => {
      throw new DOMException('No active pointer', 'NotFoundError')
    })

    pointer(el, 'pointerdown', 0)
    pointer(el, 'pointermove', 150)
    pointer(el, 'pointerup', 150)

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right')
  })

  it('si el mouse vuelve sin el botón apretado, el gesto termina sin decidir', async () => {
    const { el, onSwipe, swipe } = mountSwipe()
    await nextTick()
    const mouse = (type: string, clientX: number, buttons: number) =>
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          clientX,
          buttons,
        }),
      )

    mouse('pointerdown', 0, 1)
    // The release never arrived, for example because a context menu took it.
    mouse('pointermove', 150, 0)
    expect(swipe.offsetX.value).toBe(0)
    mouse('pointerup', 150, 0)

    expect(onSwipe).not.toHaveBeenCalled()
  })

  it('ArrowLeft con foco en el elemento llama onSwipe("left")', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()

    el.focus()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left')
  })

  it('ArrowRight llama onSwipe("right") y otras teclas no hacen nada', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right')
  })

  it('mantener una flecha apretada decide una sola vez', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true }))

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right')
  })

  it('las flechas sobre un hijo enfocable no hacen swipe', async () => {
    const { el, onSwipe } = mountSwipe()
    await nextTick()
    const link = el.querySelector('a')
    if (!link) throw new Error('falta el enlace')

    link.focus()
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
    link.dispatchEvent(event)

    expect(onSwipe).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('swipe(dir) llama onSwipe para los botones', () => {
    const { onSwipe, swipe } = mountSwipe()

    swipe.swipe('left')

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('left')
  })

  it('al desmontar quita los listeners', async () => {
    const { wrapper, el, onSwipe } = mountSwipe()
    await nextTick()

    wrapper.unmount()
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))

    expect(onSwipe).not.toHaveBeenCalled()
  })
})
