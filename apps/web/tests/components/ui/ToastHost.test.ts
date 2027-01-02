import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ToastHost from '../../../src/components/ui/ToastHost.vue'
import { useToast } from '../../../src/composables/useToast'

afterEach(() => {
  const { toasts, dismiss } = useToast()
  toasts.value.forEach((t) => dismiss(t.id))
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('ToastHost', () => {
  it('muestra los toasts en una región aria-live y permite cerrarlos', async () => {
    vi.useFakeTimers()
    const wrapper = mount(ToastHost)
    expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)
    useToast().show('Guardado', 'success')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Guardado')
    await wrapper.get('button[aria-label="Cerrar aviso"]').trigger('click')
    expect(wrapper.text()).not.toContain('Guardado')
  })

  it('un error va en rojo y lo demás en tinta', async () => {
    vi.useFakeTimers()
    const wrapper = mount(ToastHost)
    const { show } = useToast()
    show('Disponible pronto')
    show('Guardado', 'success')
    show('No pudimos guardar', 'error')
    await wrapper.vm.$nextTick()

    const backgrounds = wrapper
      .findAll('[aria-live] > div')
      .map((toast) => toast.classes().filter((name) => name.startsWith('bg-')))
    expect(backgrounds).toEqual([['bg-ink'], ['bg-ink'], ['bg-danger']])
  })

  it('el botón para cerrar se lee, no es solo un ícono', async () => {
    vi.useFakeTimers()
    const wrapper = mount(ToastHost)
    useToast().show('Guardado')
    await wrapper.vm.$nextTick()

    expect(wrapper.get('button').text()).toBe('Cerrar')
  })

  describe('con el foco', () => {
    async function open(...messages: string[]) {
      vi.useFakeTimers()
      const page = mount(
        {
          components: { ToastHost },
          template: '<div><button id="save">Guardar</button><input /><ToastHost /></div>',
        },
        { attachTo: document.body },
      )
      const show = async (message: string) => {
        useToast().show(message)
        await page.vm.$nextTick()
      }
      for (const message of messages) await show(message)
      const closeButtons = () =>
        page.findAll<HTMLButtonElement>('button[aria-label="Cerrar aviso"]')
      return {
        show,
        closeButtons,
        save: page.get<HTMLButtonElement>('#save').element,
        input: page.get('input').element,
        close: async (index = 0) => {
          closeButtons()[index]!.element.focus()
          await closeButtons()[index]!.trigger('click')
          await page.vm.$nextTick()
        },
        expire: async () => {
          await vi.advanceTimersByTimeAsync(4_000)
          await page.vm.$nextTick()
        },
      }
    }

    it('al cerrarlo vuelve a donde estaba, sin mover la página', async () => {
      const { save, close } = await open('Guardado')
      save.focus()
      const focus = vi.spyOn(save, 'focus')
      await close()
      expect(document.activeElement).toBe(save)
      expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })
    })

    it('al irse solo también', async () => {
      const { save, closeButtons, expire } = await open('Guardado')
      save.focus()
      closeButtons()[0]!.element.focus()
      await expire()
      expect(document.activeElement).toBe(save)
    })

    it('pasando de un aviso a otro vuelve a donde estaba antes del primero', async () => {
      const { save, closeButtons, close } = await open('Uno', 'Dos')
      save.focus()
      closeButtons()[0]!.element.focus()
      await close(1)
      expect(document.activeElement).toBe(save)
    })

    it('si se va otro aviso, el foco sigue en el suyo', async () => {
      const { save, closeButtons } = await open('Uno', 'Dos')
      const { toasts, dismiss } = useToast()
      const own = closeButtons()[1]!.element
      save.focus()
      own.focus()
      dismiss(toasts.value[0]!.id)
      await flushPromises()
      expect(closeButtons()).toHaveLength(1)
      expect(document.activeElement).toBe(own)
    })

    it('si llegó sin venir de ninguna parte, no va a donde estaba en el aviso anterior', async () => {
      const { save, show, close } = await open('Uno')
      save.focus()
      await close()
      save.blur()
      await show('Dos')
      await close()
      expect(document.activeElement).toBe(document.body)
    })

    it('si la persona ya salió del aviso, al irse no le quita el foco', async () => {
      const { save, input, closeButtons, expire } = await open('Guardado')
      save.focus()
      closeButtons()[0]!.element.focus()
      input.focus()
      await expire()
      expect(document.activeElement).toBe(input)
    })

    it('si nada tenía el foco, al irse no lo mueve', async () => {
      const { save, closeButtons, expire } = await open('Guardado')
      save.focus()
      closeButtons()[0]!.element.focus()
      closeButtons()[0]!.element.blur()
      await expire()
      expect(document.activeElement).toBe(document.body)
    })
  })
})
