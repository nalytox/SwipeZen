import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { onScopeDispose, readonly, ref, watch } from 'vue'
import { fetchFile } from '../../../api/candidate/files'
import { useToast } from '../../../composables/useToast'
import { isNative } from '../../../native/platform'
import { apiErrorMessage } from '../../auth/formErrors'
import { formatName } from '../format'

export function useResume(applicationId: () => string) {
  const toast = useToast()
  const isOpening = ref(false)
  let controller: AbortController | null = null

  function cancel() {
    controller?.abort()
    controller = null
    isOpening.value = false
  }

  async function open({ resumeFileId, candidate }: ApplicationForEmployer) {
    if (controller) return
    const request = (controller = new AbortController())
    isOpening.value = true
    try {
      const file = await fetchFile(resumeFileId, request.signal)
      if (request.signal.aborted) return
      const name = `CV de ${formatName(candidate)}.pdf`
      // The WebView of Android opens no `blob:` link.
      if (isNative()) {
        const { shareFile } = await import('../../../native/shareFile')
        if (!request.signal.aborted) await shareFile(file, name)
        return
      }
      // Forced to PDF: a blob URL runs with our origin, so it must never render as a page.
      const url = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
      const tab = window.open(url, '_blank')
      if (tab) {
        // A link inside the PDF opens in that tab, and its page could send ours to another address.
        tab.opener = null
        freeWhenClosed(url, tab)
      } else {
        download(url, name)
      }
    } catch (cause) {
      if (!request.signal.aborted) {
        toast.show(`No pudimos abrir su CV. ${apiErrorMessage(cause)}`, 'error')
      }
    } finally {
      if (controller === request) cancel()
    }
  }

  watch(applicationId, cancel)
  onScopeDispose(cancel)

  return { isOpening: readonly(isOpening), open }
}

// The viewer reads the URL again to save the file or to reload the tab.
function freeWhenClosed(url: string, tab: Window) {
  const timer = setInterval(() => {
    if (!tab.closed) return
    clearInterval(timer)
    URL.revokeObjectURL(url)
  }, 1000)
}

function download(url: string, name: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser reads it later: freeing it right away would leave the file empty.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
