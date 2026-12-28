import type { JobStatus } from '@swipzen/shared/common'
import {
  canChangeJobStatus,
  type JobOfferForEmployer,
  type JobOfferInput,
  type JobOfferSummary,
} from '@swipzen/shared/employer'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

// Con select, una columna nueva o interna no llega a la respuesta.
const jobFields = {
  id: true,
  title: true,
  companyName: true,
  imageFileId: true,
  location: true,
  comunaCode: true,
  modality: true,
  contractType: true,
  workSchedule: true,
  experienceLevel: true,
  educationLevel: true,
  language: true,
  isInclusive: true,
  category: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  summary: true,
  sectionExperience: true,
  sectionProfile: true,
  sectionResponsibilities: true,
  sectionBenefits: true,
  status: true,
  publishedAt: true,
} satisfies Record<keyof JobOfferForEmployer, true>

type JobRow = Prisma.JobOfferGetPayload<{ select: typeof jobFields }>

function toJobOffer({ publishedAt, ...job }: JobRow): JobOfferForEmployer {
  return { ...job, publishedAt: publishedAt?.toISOString() ?? null }
}

function ownJobs(userId: string): Prisma.JobOfferWhereInput {
  return { deletedAt: null, employer: { userId } }
}

// Una oferta ajena o borrada queda igual que una que no existe.
function ownJob(userId: string, id: string): Prisma.JobOfferWhereInput {
  return { id, ...ownJobs(userId) }
}

function findEmployer(userId: string) {
  return prisma.employerProfile.findUnique({
    where: { userId },
    select: { id: true, companyName: true },
  })
}

const NO_APPLICATIONS = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 }

export async function listJobs(userId: string): Promise<JobOfferSummary[]> {
  const jobs = await prisma.jobOffer.findMany({
    where: ownJobs(userId),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, title: true, status: true },
  })
  // Una sola consulta agrupada para todas, en vez de una por oferta.
  const totals = await prisma.application.groupBy({
    by: ['jobOfferId', 'status'],
    where: { jobOfferId: { in: jobs.map((job) => job.id) } },
    _count: true,
  })
  const summaries = new Map(jobs.map((job) => [job.id, { ...job, counts: { ...NO_APPLICATIONS } }]))
  for (const { jobOfferId, status, _count } of totals) {
    summaries.get(jobOfferId)!.counts[status] = _count
  }
  return [...summaries.values()]
}

export async function createJob(
  userId: string,
  input: JobOfferInput,
): Promise<JobOfferForEmployer> {
  const employer = await findEmployer(userId)
  if (!employer) {
    throw new AppError('NOT_FOUND', {
      message: 'Completa el perfil de tu empresa antes de crear una oferta.',
    })
  }
  const job = await prisma.jobOffer.create({
    data: {
      ...input,
      companyName: input.companyName ?? employer.companyName,
      employerId: employer.id,
    },
    select: jobFields,
  })
  return toJobOffer(job)
}

export async function getJob(userId: string, id: string): Promise<JobOfferForEmployer> {
  const job = await prisma.jobOffer.findFirst({ where: ownJob(userId, id), select: jobFields })
  if (!job) throw new AppError('NOT_FOUND')
  return toJobOffer(job)
}

export async function updateJob(
  userId: string,
  id: string,
  input: JobOfferInput,
): Promise<JobOfferForEmployer> {
  const employer = await findEmployer(userId)
  if (!employer) throw new AppError('NOT_FOUND')
  const [job] = await prisma.jobOffer.updateManyAndReturn({
    where: ownJob(userId, id),
    data: { ...input, companyName: input.companyName ?? employer.companyName },
    select: jobFields,
  })
  if (!job) throw new AppError('NOT_FOUND')
  return toJobOffer(job)
}

export async function changeJobStatus(
  userId: string,
  id: string,
  status: JobStatus,
): Promise<JobOfferForEmployer> {
  const where = ownJob(userId, id)
  const current = await prisma.jobOffer.findFirst({
    where,
    select: { status: true, publishedAt: true },
  })
  if (!current) throw new AppError('NOT_FOUND')
  if (!canChangeJobStatus(current.status, status)) throw new AppError('INVALID_JOB_STATUS')
  const isFirstPublication = status === 'ACTIVE' && !current.publishedAt
  const [job] = await prisma.jobOffer.updateManyAndReturn({
    // Con el estado leído en el where, de dos cambios a la vez solo uno encuentra la fila.
    where: { ...where, status: current.status },
    data: { status, publishedAt: isFirstPublication ? new Date() : undefined },
    select: jobFields,
  })
  if (!job) throw new AppError('INVALID_JOB_STATUS')
  return toJobOffer(job)
}

export async function deleteJob(userId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Espera a quien esté postulando: sin el bloqueo no lo cuenta, y la clave foránea da un 500.
    const [job] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM job_offers
      WHERE id = ${id} AND deleted_at IS NULL
        AND employer_id = (SELECT id FROM employer_profiles WHERE user_id = ${userId})
      FOR UPDATE`
    if (!job) throw new AppError('NOT_FOUND')
    const applications = await tx.application.count({ where: { jobOfferId: id } })
    if (applications === 0) {
      await tx.jobOffer.delete({ where: { id } })
    } else {
      await tx.jobOffer.update({ where: { id }, data: { status: 'CLOSED', deletedAt: new Date() } })
    }
  })
}
