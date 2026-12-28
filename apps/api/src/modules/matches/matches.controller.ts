import type { MatchDetail, MatchSummary, Paginated } from '@swipzen/shared/common'
import type { CreateMatchInput, MatchesQuery } from '@swipzen/shared/employer'
import type { Request, Response } from 'express'
import { currentUser } from '../../middleware/auth'
import * as matchesService from './matches.service'

export async function confirm(req: Request, res: Response<MatchDetail>) {
  const input: CreateMatchInput = req.body
  res.status(201).json(await matchesService.confirm(currentUser(req).id, input))
}

export async function list(req: Request, res: Response<Paginated<MatchSummary>>) {
  const query: MatchesQuery = res.locals.query
  res.json(await matchesService.list(currentUser(req), query))
}

export async function get(req: Request<{ id: string }>, res: Response<MatchDetail>) {
  res.json(await matchesService.get(currentUser(req), req.params.id))
}
