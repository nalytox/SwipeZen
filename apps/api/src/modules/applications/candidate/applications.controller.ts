import type { ApplicationInput } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import type { Request, Response } from 'express'
import { currentUser } from '../../../middleware/auth'
import * as applicationsService from './applications.service'

export async function apply(req: Request, res: Response<ApplicationForCandidate>) {
  const input: ApplicationInput = req.body
  res.status(201).json(await applicationsService.apply(currentUser(req).id, input))
}
