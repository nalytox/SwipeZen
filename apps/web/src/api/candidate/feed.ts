import {
  FeedCountSchema,
  PendingOfferSchema,
  type FeedFilters,
  type PendingOffer,
} from '@swipzen/shared/candidate'
import {
  JobOfferCardSchema,
  JobOfferPublicSchema,
  paginated,
  type JobOfferCard,
  type JobOfferPublic,
  type Paginated,
  type SwipeDirection,
} from '@swipzen/shared/common'
import { apiFetch } from '../client'

const FEED = '/feed/jobs'
const PENDING = '/feed/pending'
const FeedPageSchema = paginated(JobOfferCardSchema)

// The API answers 400 to an empty filter, so only the ones in use are sent.
function toQuery(filters: FeedFilters, cursor?: string): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ ...filters, cursor })) {
    if (value === undefined) continue
    for (const item of [value].flat()) query.append(name, String(item))
  }
  return query.size > 0 ? `?${query}` : ''
}

export function getFeed(
  filters: FeedFilters,
  cursor?: string,
  signal?: AbortSignal,
): Promise<Paginated<JobOfferCard>> {
  return apiFetch(`${FEED}${toQuery(filters, cursor)}`, { schema: FeedPageSchema, signal })
}

export async function countFeed(filters: FeedFilters, signal?: AbortSignal): Promise<number> {
  const { count } = await apiFetch(`${FEED}/count${toQuery(filters)}`, {
    schema: FeedCountSchema,
    signal,
  })
  return count
}

export function getOffer(id: string, signal?: AbortSignal): Promise<JobOfferPublic> {
  return apiFetch(`/jobs/${encodeURIComponent(id)}`, { schema: JobOfferPublicSchema, signal })
}

export function swipeOffer(id: string, direction: SwipeDirection): Promise<void> {
  return apiFetch<void>(`${FEED}/${encodeURIComponent(id)}/swipe`, {
    method: 'POST',
    body: { direction },
  })
}

export function getPending(signal?: AbortSignal): Promise<PendingOffer[]> {
  return apiFetch(PENDING, { schema: PendingOfferSchema.array(), signal })
}

export function discardPending(id: string): Promise<void> {
  return apiFetch<void>(`${PENDING}/${encodeURIComponent(id)}/discard`, { method: 'POST' })
}
