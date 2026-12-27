import type { ApplicationInput, ApplicationsQuery } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import type { Request, Response } from 'express'
import { currentUser } from '../../../middleware/auth'
import * as applicationsService from './applications.service'

export async function apply(req: Request, res: Response<ApplicationForCandidate>) {
  const input: ApplicationInput = req.body
  res.status(201).json(await applicationsService.apply(currentUser(req).id, input))
}

export async function listMine(req: Request, res: Response<ApplicationForCandidate[]>) {
  const query: ApplicationsQuery = res.locals.query
  res.json(await applicationsService.listMine(currentUser(req).id, query))
}

export async function getMine(
  req: Request<{ id: string }>,
  res: Response<ApplicationForCandidate>,
) {
  res.json(await applicationsService.getMine(currentUser(req).id, req.params.id))
}

export async function withdraw(
  req: Request<{ id: string }>,
  res: Response<ApplicationForCandidate>,
) {
  res.json(await applicationsService.withdraw(currentUser(req).id, req.params.id))
}
