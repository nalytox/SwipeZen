import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, ref } from 'vue'
import AppButton from '../../../src/components/ui/AppButton.vue'
import AppModal from '../../../src/components/ui/AppModal.vue'
import { useToast } from '../../../src/composables/useToast'

afterEach(() => {
  document.body.innerHTML = ''
})

function mountModal(open = true) {
  return mount(AppModal, {
    props: { open, title: 'Confirmar' },
    slots: { default: '<button>Aceptar</button>' },
    attachTo: document.body,
  })
}

describe('AppModal', () => {
  it('se muestra en body como diálogo con título', () => {
    const wrapper = mountModal()
    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(document.body.textContent).toContain('Confirmar')
    wrapper.unmount()
  })

  it('emite update:open con false al presionar Esc', async () => {
    const wrapper = mountModal()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })

  it('emite update:open con false con el botón Volver', () => {
    const wrapper = mountModal()
    const buttons = Array.from(document.body.querySelectorAll('button'))
    buttons.find((button) => button.textContent.trim() === 'Volver')?.click()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })

  it('emite update:open con false al hacer clic en el fondo', () => {
    const wrapper = mountModal()
    const backdrop = document.body.querySelector<HTMLElement>('[data-modal-backdrop]')
    backdrop?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('update:open')).toEqual([[false]])
    wrapper.unmount()
  })

  it('el segundo clic de un doble clic, que cae en el fondo, no lo cierra', () => {
    const wrapper = mountModal()
    const backdrop = document.body.querySelector<HTMLElement>('[data-modal-backdrop]')
    backdrop?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
    expect(wrapper.emitted('update:open')).toBeUndefined()
    wrapper.unmount()
  })

  it('al abrirse cierra los avisos anteriores, que en un teléfono lo tapan', async () => {
    const { toasts, show } = useToast()
    const wrapper = mountModal(false)
    show('Guardado')
    expect(toasts.value).toHaveLength(1)
    await wrapper.setProps({ open: true })
    expect(toasts.value).toHaveLength(0)
    show('No pudimos guardar', 'error')
    expect(toasts.value).toHaveLength(1)
    wrapper.unmount()
  })

  it('cerrado no muestra nada', () => {
    const wrapper = mountModal(false)
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    wrapper.unmount()
  })

  describe('con el puntero', () => {
    function pointerAt(selector: string, type: string) {
      const target = document.body.querySelector(selector)
      target?.dispatchEvent(new MouseEvent(type, { bubbles: true }))
    }
    const BACKDROP = '[data-modal-backdrop]'
    const PANEL = '[role="dialog"]'

    // The browser sends the click to the closest common ancestor: here, always the backdrop.
    it.each([
      ['bajar y subir en el fondo cierra', BACKDROP, BACKDROP, [[false]]],
      ['soltar en el fondo una selección de texto no cierra', PANEL, BACKDROP, undefined],
      ['bajar en el fondo y soltar en el panel no cierra', BACKDROP, PANEL, undefined],
    ])('%s', (_case, down, up, expected) => {
      const wrapper = mountModal()

      pointerAt(down, 'pointerdown')
      pointerAt(up, 'pointerup')
      pointerAt(BACKDROP, 'click')

      expect(wrapper.emitted('update:open')).toEqual(expected)
      wrapper.unmount()
    })
  })

  describe('el foco no sale del diálogo', () => {
    const Confirm = defineComponent({
      components: { AppModal, AppButton },
      setup: () => ({ open: ref(true), loading: ref(false), done: ref(false) }),
      template: `
        <button id="outside">Detrás</button>
        <AppModal v-model:open="open" title="Confirmar">
          <p v-if="done">Listo</p>
          <AppButton v-else id="confirm" :loading="loading">Aceptar</AppButton>
        </AppModal>`,
    })

    async function mountFocused() {
      const wrapper = mount(Confirm, { attachTo: document.body })
      await flushPromises()
      document.body.querySelector<HTMLElement>('#confirm')?.focus()
      return wrapper
    }

    it('cuando el botón enfocado pasa a loading', async () => {
      const wrapper = await mountFocused()

      wrapper.vm.loading = true
      await flushPromises()

      expect(document.activeElement?.getAttribute('role')).toBe('dialog')
      wrapper.unmount()
    })

    it('cuando el elemento enfocado desaparece', async () => {
      const wrapper = await mountFocused()

      wrapper.vm.done = true
      await flushPromises()

      expect(document.activeElement?.getAttribute('role')).toBe('dialog')
      wrapper.unmount()
    })

    it('Tab desde fuera del panel vuelve a entrar', async () => {
      const wrapper = await mountFocused()
      document.querySelector<HTMLElement>('#outside')?.focus()

      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      )

      expect(document.activeElement?.textContent?.trim()).toBe('Volver')
      wrapper.unmount()
    })
  })
})
