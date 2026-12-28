import type { MatchDetail } from '@swipzen/shared/common'
import type { CreateMatchInput } from '@swipzen/shared/employer'
import type { Request, Response } from 'express'
import { currentUser } from '../../middleware/auth'
import * as matchesService from './matches.service'

export async function confirm(req: Request, res: Response<MatchDetail>) {
  const input: CreateMatchInput = req.body
  res.status(201).json(await matchesService.confirm(currentUser(req).id, input))
}
