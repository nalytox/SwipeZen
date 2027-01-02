import {
  ApplicationForEmployerSchema,
  paginated,
  type ApplicationForEmployer,
  type ApplicationStatus,
  type Paginated,
  type ReviewDecision,
} from '@swipzen/shared/common'
import { apiFetch } from '../client'

const PageSchema = paginated(ApplicationForEmployerSchema)

function getPage(path: string, status: ApplicationStatus, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ status })
  if (cursor) query.set('cursor', cursor)
  return apiFetch(`${path}?${query}`, { schema: PageSchema, signal })
}

// The ids are encoded because they come from the address the person opened.
export function getApplicants(
  jobId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<Paginated<ApplicationForEmployer>> {
  const path = `/employer/jobs/${encodeURIComponent(jobId)}/applications`
  return getPage(path, 'PENDING', cursor, signal)
}

// Of all their offers: who still has to confirm the Match.
export function getAccepted(
  cursor?: string,
  signal?: AbortSignal,
): Promise<Paginated<ApplicationForEmployer>> {
  return getPage('/employer/applications', 'ACCEPTED', cursor, signal)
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
