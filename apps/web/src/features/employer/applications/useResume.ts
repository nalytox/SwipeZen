import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { onScopeDispose, readonly, ref, watch } from 'vue'
import { fetchFile } from '../../../api/candidate/files'
import { useToast } from '../../../composables/useToast'
import { apiErrorMessage } from '../../auth/formErrors'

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
      // Forced to PDF: a blob URL runs with our origin, so it must never render as a page.
      const url = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
      if (!window.open(url, '_blank')) {
        download(url, `CV de ${candidate.firstName} ${candidate.lastName}.pdf`)
      }
      // The new tab or the download reads it later: freeing it right away would leave it empty.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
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

function download(url: string, name: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
}
