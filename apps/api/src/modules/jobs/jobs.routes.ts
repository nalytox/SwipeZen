import { JobOfferInputSchema, JobStatusInputSchema } from '@swipzen/shared/employer'
import { Router } from 'express'
import { requireRole } from '../../middleware/auth'
import { idParams, validate } from '../../middleware/validate'
import * as controller from './jobs.controller'

export const jobsRouter = Router()

jobsRouter.use(requireRole('EMPLOYER'))

jobsRouter.get('/', controller.listJobs)
jobsRouter.post('/', validate({ body: JobOfferInputSchema }), controller.createJob)
jobsRouter.get('/:id', validate({ params: idParams }), controller.getJob)
jobsRouter.put(
  '/:id',
  validate({ params: idParams, body: JobOfferInputSchema }),
  controller.updateJob,
)
jobsRouter.patch(
  '/:id/status',
  validate({ params: idParams, body: JobStatusInputSchema }),
  controller.changeJobStatus,
)
jobsRouter.delete('/:id', validate({ params: idParams }), controller.deleteJob)
