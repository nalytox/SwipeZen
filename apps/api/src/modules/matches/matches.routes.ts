import { CreateMatchSchema } from '@swipzen/shared/employer'
import { Router } from 'express'
import { requireRole } from '../../middleware/auth'
import { validate } from '../../middleware/validate'
import * as controller from './matches.controller'

export const matchesRouter = Router()

matchesRouter.post(
  '/',
  requireRole('CANDIDATE'),
  validate({ body: CreateMatchSchema }),
  controller.confirm,
)
