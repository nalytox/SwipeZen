import { ApplicationInputSchema } from '@swipzen/shared/candidate'
import { Router } from 'express'
import { requireRole } from '../../../middleware/auth'
import { validate } from '../../../middleware/validate'
import * as controller from './applications.controller'

export const candidateApplicationsRouter = Router()

candidateApplicationsRouter.use(requireRole('CANDIDATE'))
candidateApplicationsRouter.post('/', validate({ body: ApplicationInputSchema }), controller.apply)
