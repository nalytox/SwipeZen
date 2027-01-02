import {
  ApplicationForEmployerSchema,
  paginated,
  type ApplicationForEmployer,
  type Paginated,
  type ReviewDecision,
} from '@swipzen/shared/common'
import { apiFetch } from '../client'

const PageSchema = paginated(ApplicationForEmployerSchema)

// The ids are encoded because they come from the address the person opened.
export function getApplicants(
  jobId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<Paginated<ApplicationForEmployer>> {
  const query = new URLSearchParams({ status: 'PENDING' })
  if (cursor) query.set('cursor', cursor)
  return apiFetch(`/employer/jobs/${encodeURIComponent(jobId)}/applications?${query}`, {
    schema: PageSchema,
    signal,
  })
}

export function getApplication(id: string, signal?: AbortSignal): Promise<ApplicationForEmployer> {
  return apiFetch(`/employer/applications/${encodeURIComponent(id)}`, {
    schema: ApplicationForEmployerSchema,
    signal,
  })
}

export function reviewApplication(
  id: string,
  decision: ReviewDecision,
): Promise<ApplicationForEmployer> {
  return apiFetch(`/employer/applications/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: { decision },
    schema: ApplicationForEmployerSchema,
  })
}
