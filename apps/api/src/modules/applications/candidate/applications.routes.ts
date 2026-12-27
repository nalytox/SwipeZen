import { ApplicationInputSchema, ApplicationsQuerySchema } from '@swipzen/shared/candidate'
import { Router } from 'express'
import { requireRole } from '../../../middleware/auth'
import { idParams, validate } from '../../../middleware/validate'
import * as controller from './applications.controller'

export const candidateApplicationsRouter = Router()

candidateApplicationsRouter.use(requireRole('CANDIDATE'))
candidateApplicationsRouter.post('/', validate({ body: ApplicationInputSchema }), controller.apply)
candidateApplicationsRouter.get(
  '/mine',
  validate({ query: ApplicationsQuerySchema }),
  controller.listMine,
)
candidateApplicationsRouter.get('/:id', validate({ params: idParams }), controller.getMine)
candidateApplicationsRouter.post(
  '/:id/withdraw',
  validate({ params: idParams }),
  controller.withdraw,
)
