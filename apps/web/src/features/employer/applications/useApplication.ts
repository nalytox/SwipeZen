import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { onScopeDispose, readonly, ref, shallowRef, watch } from 'vue'
import { getApplication } from '../../../api/employer/applications'
import { ApiRequestError } from '../../../api/client'
import { apiErrorMessage } from '../../auth/formErrors'

export function useApplication(id: () => string) {
  const application = shallowRef<ApplicationForEmployer | null>(null)
  const notFound = ref(false)
  const error = ref<string | null>(null)
  let controller = new AbortController()

  async function load() {
    controller.abort()
    controller = new AbortController()
    const { signal } = controller
    application.value = null
    notFound.value = false
    error.value = null
    try {
      const found = await getApplication(id(), signal)
      if (!signal.aborted) application.value = found
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof ApiRequestError && cause.code === 'NOT_FOUND') notFound.value = true
      else error.value = apiErrorMessage(cause)
    }
  }

  function replace(updated: ApplicationForEmployer) {
    if (updated.id !== id()) return
    // A load still on its way may answer with how it was before.
    controller.abort()
    error.value = null
    application.value = updated
  }

  watch(id, load, { immediate: true })
  onScopeDispose(() => controller.abort())

  return { application, notFound: readonly(notFound), error: readonly(error), load, replace }
}
