import { MatchDetailSchema, type MatchDetail } from '@swipzen/shared/common'
import { apiFetch } from '../client'

export function confirmMatch(applicationId: string): Promise<MatchDetail> {
  return apiFetch('/matches', {
    method: 'POST',
    body: { applicationId },
    schema: MatchDetailSchema,
  })
}

export function getMatch(id: string, signal?: AbortSignal): Promise<MatchDetail> {
  return apiFetch(`/matches/${encodeURIComponent(id)}`, { schema: MatchDetailSchema, signal })
}
