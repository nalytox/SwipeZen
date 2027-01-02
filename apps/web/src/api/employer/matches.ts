import {
  MatchDetailSchema,
  paginated,
  type MatchDetail,
  type Paginated,
} from '@swipzen/shared/common'
import type { MatchesQuery } from '@swipzen/shared/employer'
import { apiFetch } from '../client'

const PageSchema = paginated(MatchDetailSchema)

export function getMatches(
  { jobOfferId, cursor }: MatchesQuery = {},
  signal?: AbortSignal,
): Promise<Paginated<MatchDetail>> {
  const params = new URLSearchParams()
  if (jobOfferId) params.set('jobOfferId', jobOfferId)
  if (cursor) params.set('cursor', cursor)
  const query = params.size > 0 ? `?${params}` : ''
  return apiFetch(`/matches${query}`, { schema: PageSchema, signal })
}
