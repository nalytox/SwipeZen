import { CreateMatchSchema, MatchesQuerySchema } from '@swipzen/shared/employer'
import { Router } from 'express'
import { requireAuth, requireRole } from '../../middleware/auth'
import { idParams, validate } from '../../middleware/validate'
import * as controller from './matches.controller'

export const matchesRouter = Router()

matchesRouter.post(
  '/',
  requireRole('CANDIDATE'),
  validate({ body: CreateMatchSchema }),
  controller.confirm,
)
matchesRouter.get('/', requireAuth, validate({ query: MatchesQuerySchema }), controller.list)
matchesRouter.get('/:id', requireAuth, validate({ params: idParams }), controller.get)
