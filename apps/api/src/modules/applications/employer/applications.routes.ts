import { ApplicantsQuerySchema, ReviewInputSchema } from '@swipzen/shared/employer'
import { Router } from 'express'
import { requireRole } from '../../../middleware/auth'
import { idParams, validate } from '../../../middleware/validate'
import * as controller from './applications.controller'

export const employerApplicationsRouter = Router()

employerApplicationsRouter.use(requireRole('EMPLOYER'))
employerApplicationsRouter.get(
  '/jobs/:id/applications',
  validate({ params: idParams, query: ApplicantsQuerySchema }),
  controller.listApplicants,
)
employerApplicationsRouter.get(
  '/applications',
  validate({ query: ApplicantsQuerySchema }),
  controller.listApplications,
)
employerApplicationsRouter.get(
  '/applications/:id',
  validate({ params: idParams }),
  controller.getApplication,
)
employerApplicationsRouter.post(
  '/applications/:id/review',
  validate({ params: idParams, body: ReviewInputSchema }),
  controller.reviewApplication,
)
