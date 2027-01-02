import { onBeforeUnmount, type Ref } from 'vue'
import { isNative } from '../../../native/platform'

type Options = {
  submitting: Ref<boolean>
  canDiscard: () => boolean
  close: () => void
  // Without the sheet behind, going back leaves the page, which already asks.
  hasSheet: boolean
}

// The back button of Android arrives as Escape (native/start.ts). In the browser it is ignored.
export function useCloseOnBack({ submitting, canDiscard, close, hasSheet }: Options) {
  if (!isNative()) return

  function onBack(event: KeyboardEvent) {
    if (event.key !== 'Escape' || (!hasSheet && !submitting.value)) return
    event.preventDefault()
    if (!submitting.value && canDiscard()) close()
  }

  document.addEventListener('keydown', onBack)
  onBeforeUnmount(() => document.removeEventListener('keydown', onBack))
}
