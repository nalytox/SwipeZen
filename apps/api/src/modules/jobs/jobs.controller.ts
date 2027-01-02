import type {
  JobOfferForEmployer,
  JobOfferInput,
  JobOfferSummary,
  JobQuestionsInput,
  JobStatusInput,
} from '@swipzen/shared/employer'
import type { Request, Response } from 'express'
import { currentUser } from '../../middleware/auth'
import * as jobsService from './jobs.service'

export async function listJobs(req: Request, res: Response<JobOfferSummary[]>) {
  res.json(await jobsService.listJobs(currentUser(req).id))
}

export async function createJob(req: Request, res: Response<JobOfferForEmployer>) {
  const input: JobOfferInput = req.body
  res.status(201).json(await jobsService.createJob(currentUser(req).id, input))
}

export async function getJob(req: Request<{ id: string }>, res: Response<JobOfferForEmployer>) {
  res.json(await jobsService.getJob(currentUser(req).id, req.params.id))
}

export async function updateJob(req: Request<{ id: string }>, res: Response<JobOfferForEmployer>) {
  const input: JobOfferInput = req.body
  res.json(await jobsService.updateJob(currentUser(req).id, req.params.id, input))
}

export async function changeJobStatus(
  req: Request<{ id: string }>,
  res: Response<JobOfferForEmployer>,
) {
  const { status }: JobStatusInput = req.body
  res.json(await jobsService.changeJobStatus(currentUser(req).id, req.params.id, status))
}

export async function replaceQuestions(
  req: Request<{ id: string }>,
  res: Response<JobOfferForEmployer>,
) {
  const input: JobQuestionsInput = req.body
  res.json(await jobsService.replaceQuestions(currentUser(req).id, req.params.id, input))
}

export async function deleteJob(req: Request<{ id: string }>, res: Response) {
  await jobsService.deleteJob(currentUser(req).id, req.params.id)
  res.sendStatus(204)
}
