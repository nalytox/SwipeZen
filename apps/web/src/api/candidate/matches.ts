import {
  MatchDetailSchema,
  paginated,
  type MatchDetail,
  type Paginated,
} from '@swipzen/shared/common'
import { apiFetch } from '../client'

const MatchPageSchema = paginated(MatchDetailSchema)

export function getMatches(cursor?: string, signal?: AbortSignal): Promise<Paginated<MatchDetail>> {
  const query = cursor === undefined ? '' : `?${new URLSearchParams({ cursor })}`
  return apiFetch(`/matches${query}`, { schema: MatchPageSchema, signal })
}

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
