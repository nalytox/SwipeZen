import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import type { ApplicantsQuery, ReviewInput } from '@swipzen/shared/employer'
import type { Request, Response } from 'express'
import { currentUser } from '../../../middleware/auth'
import * as applicationsService from './applications.service'

export async function listApplicants(
  req: Request<{ id: string }>,
  res: Response<Paginated<ApplicationForEmployer>>,
) {
  const query: ApplicantsQuery = res.locals.query
  res.json(await applicationsService.listApplicants(currentUser(req).id, req.params.id, query))
}

export async function listApplications(
  req: Request,
  res: Response<Paginated<ApplicationForEmployer>>,
) {
  const query: ApplicantsQuery = res.locals.query
  res.json(await applicationsService.listApplications(currentUser(req).id, query))
}

export async function getApplication(
  req: Request<{ id: string }>,
  res: Response<ApplicationForEmployer>,
) {
  res.json(await applicationsService.getApplication(currentUser(req).id, req.params.id))
}

export async function reviewApplication(
  req: Request<{ id: string }, ApplicationForEmployer, ReviewInput>,
  res: Response<ApplicationForEmployer>,
) {
  res.json(
    await applicationsService.reviewApplication(currentUser(req).id, req.params.id, req.body),
  )
}
