import type { ApplicationInput } from '@swipzen/shared/candidate'
import { ApplicationForCandidateSchema, type ApplicationForCandidate } from '@swipzen/shared/common'
import { apiFetch } from '../client'

export function apply(input: ApplicationInput): Promise<ApplicationForCandidate> {
  return apiFetch('/applications', {
    method: 'POST',
    body: input,
    schema: ApplicationForCandidateSchema,
  })
}

export function getApplications(signal?: AbortSignal): Promise<ApplicationForCandidate[]> {
  return apiFetch('/applications/mine', { schema: ApplicationForCandidateSchema.array(), signal })
}

export function withdrawApplication(id: string): Promise<ApplicationForCandidate> {
  return apiFetch(`/applications/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
    schema: ApplicationForCandidateSchema,
  })
}
