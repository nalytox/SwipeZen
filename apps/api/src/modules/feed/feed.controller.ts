import type {
  FeedCount,
  FeedFilters,
  FeedQuery,
  PendingOffer,
  SwipeInput,
} from '@swipzen/shared/candidate'
import type { JobOfferCard, JobOfferPublic, Paginated } from '@swipzen/shared/common'
import type { Request, Response } from 'express'
import { currentUser } from '../../middleware/auth'
import * as feedService from './feed.service'
import * as pendingService from './pending.service'

export async function listJobs(req: Request, res: Response<Paginated<JobOfferCard>>) {
  const query: FeedQuery = res.locals.query
  res.json(await feedService.listJobs(currentUser(req).id, query))
}

export async function countJobs(req: Request, res: Response<FeedCount>) {
  const filters: FeedFilters = res.locals.query
  res.json({ count: await feedService.countJobs(currentUser(req).id, filters) })
}

export async function getJob(req: Request<{ id: string }>, res: Response<JobOfferPublic>) {
  res.json(await feedService.getJob(req.params.id))
}

export async function swipeJob(req: Request<{ id: string }>, res: Response) {
  const { direction }: SwipeInput = req.body
  await feedService.swipeJob(currentUser(req).id, req.params.id, direction)
  res.sendStatus(204)
}

export async function listPending(req: Request, res: Response<PendingOffer[]>) {
  res.json(await pendingService.listPending(currentUser(req).id))
}

export async function discardPending(req: Request<{ id: string }>, res: Response) {
  await pendingService.discardPending(currentUser(req).id, req.params.id)
  res.sendStatus(204)
}
