import { nextTick, ref, type Ref } from 'vue'
import { useToast } from '../../../composables/useToast'

// A button loses the focus when it is disabled. If the person moved it meanwhile, it stays there.
function isFocusLost() {
  const active = document.activeElement
  return !active || active === document.body || active.matches(':disabled')
}

// For a "Ver más" below a list whose names are links in an h2. The button may be gone with the last
// page, so the focus goes to the first name that was not there.
export function useShowMore(
  root: Readonly<Ref<HTMLElement | null>>,
  loadMore: () => Promise<void>,
  failure: string,
) {
  const toast = useToast()
  const loadingMore = ref(false)

  const names = () => [...(root.value?.querySelectorAll<HTMLElement>('h2 a') ?? [])]

  async function showMore(event: MouseEvent) {
    if (loadingMore.value) return
    const button = event.currentTarget as HTMLElement
    const shownCount = names().length
    loadingMore.value = true
    try {
      await loadMore()
    } catch {
      toast.show(failure, 'error')
    }
    const movesFocus = isFocusLost()
    loadingMore.value = false
    await nextTick()
    if (!movesFocus) return
    const firstNew = names()[shownCount]
    if (firstNew) firstNew.focus()
    else if (button.isConnected) button.focus()
    else names()[shownCount - 1]?.focus()
  }

  return { loadingMore, showMore }
}
