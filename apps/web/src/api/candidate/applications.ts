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
