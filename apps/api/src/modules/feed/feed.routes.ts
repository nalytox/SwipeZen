import { FeedFiltersSchema, FeedQuerySchema, SwipeInputSchema } from '@swipzen/shared/candidate'
import { Router } from 'express'
import { requireRole } from '../../middleware/auth'
import { idParams, validate } from '../../middleware/validate'
import * as controller from './feed.controller'

export const feedRouter = Router()

feedRouter.use(requireRole('CANDIDATE'))
feedRouter.get('/jobs', validate({ query: FeedQuerySchema }), controller.listJobs)
feedRouter.get('/jobs/count', validate({ query: FeedFiltersSchema }), controller.countJobs)
feedRouter.post(
  '/jobs/:id/swipe',
  validate({ params: idParams, body: SwipeInputSchema }),
  controller.swipeJob,
)
feedRouter.get('/pending', controller.listPending)
feedRouter.post('/pending/:id/discard', validate({ params: idParams }), controller.discardPending)

export const jobDetailRouter = Router()

jobDetailRouter.use(requireRole('CANDIDATE'))
jobDetailRouter.get('/:id', validate({ params: idParams }), controller.getJob)
