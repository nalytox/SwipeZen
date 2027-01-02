import type { JobStatus } from '@swipzen/shared/common'
import {
  JobOfferForEmployerSchema,
  JobOfferSummarySchema,
  type JobOfferForEmployer,
  type JobOfferInput,
  type JobOfferSummary,
  type JobQuestionsInput,
} from '@swipzen/shared/employer'
import { apiFetch } from '../client'

const JOBS = '/employer/jobs'
const schema = JobOfferForEmployerSchema

// Encoded, because the id comes from the address the person opened.
function jobPath(id: string): string {
  return `${JOBS}/${encodeURIComponent(id)}`
}

export function getJobs(signal?: AbortSignal): Promise<JobOfferSummary[]> {
  return apiFetch(JOBS, { schema: JobOfferSummarySchema.array(), signal })
}

export function createJob(input: JobOfferInput): Promise<JobOfferForEmployer> {
  return apiFetch(JOBS, { method: 'POST', body: input, schema })
}

export function getJob(id: string): Promise<JobOfferForEmployer> {
  return apiFetch(jobPath(id), { schema })
}

export function updateJob(id: string, input: JobOfferInput): Promise<JobOfferForEmployer> {
  return apiFetch(jobPath(id), { method: 'PUT', body: input, schema })
}

export function replaceQuestions(
  id: string,
  input: JobQuestionsInput,
): Promise<JobOfferForEmployer> {
  return apiFetch(`${jobPath(id)}/questions`, { method: 'PUT', body: input, schema })
}

export function changeJobStatus(id: string, status: JobStatus): Promise<JobOfferForEmployer> {
  return apiFetch(`${jobPath(id)}/status`, { method: 'PATCH', body: { status }, schema })
}

export function deleteJob(id: string): Promise<void> {
  return apiFetch<void>(jobPath(id), { method: 'DELETE' })
}
