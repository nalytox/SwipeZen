import { flushPromises, type DOMWrapper } from '@vue/test-utils'

// The file input inside the label with that text. jsdom has no file dialog: as in a browser, choosing
// the file that is already there fires nothing, and clearing the value forgets it.
export function filePicker(main: Pick<DOMWrapper<Element>, 'findAll'>, text: RegExp) {
  const input = main
    .findAll('label')
    .find((label) => text.test(label.text()))
    ?.find<HTMLInputElement>('input[type="file"]')
  if (!input?.exists()) throw new Error(`No se puede elegir un archivo en ${text}`)

  let chosen: File[] = []
  Object.defineProperties(input.element, {
    files: { configurable: true, get: () => chosen },
    value: { configurable: true, get: () => chosen[0]?.name ?? '', set: () => (chosen = []) },
  })
  return {
    input,
    label: () => input.element.closest('label')?.textContent?.trim(),
    choose: async (file: File) => {
      if (chosen[0] === file) return
      chosen = [file]
      await input.trigger('change')
      await flushPromises()
    },
  }
}
