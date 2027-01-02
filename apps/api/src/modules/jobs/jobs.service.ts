import type { JobStatus } from '@swipzen/shared/common'
import {
  canChangeJobStatus,
  type JobOfferForEmployer,
  type JobOfferInput,
  type JobOfferSummary,
  type JobQuestionsInput,
} from '@swipzen/shared/employer'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { applyTransition } from '../applications/application-status'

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
  questions: {
    orderBy: { position: 'asc' },
    select: { id: true, text: true, position: true, isRequired: true },
  },
  _count: { select: { applications: true } },
} satisfies Record<Exclude<keyof JobOfferForEmployer, 'areQuestionsLocked'> | '_count', unknown> &
  Prisma.JobOfferSelect

type JobRow = Prisma.JobOfferGetPayload<{ select: typeof jobFields }>

function toJobOffer({ publishedAt, _count, ...job }: JobRow): JobOfferForEmployer {
  return {
    ...job,
    publishedAt: publishedAt?.toISOString() ?? null,
    areQuestionsLocked: _count.applications > 0,
  }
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

// updateMany no devuelve las preguntas: se lee en la misma transacción, con la fila aún tomada.
function updateAndRead(
  id: string,
  where: Prisma.JobOfferWhereInput,
  data: Prisma.JobOfferUpdateManyMutationInput,
): Promise<JobRow | null> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.jobOffer.updateMany({ where, data })
    return count ? tx.jobOffer.findUniqueOrThrow({ where: { id }, select: jobFields }) : null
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
  const job = await updateAndRead(id, ownJob(userId, id), {
    ...input,
    companyName: input.companyName ?? employer.companyName,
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
  const job = await updateAndRead(
    id,
    // Con el estado leído en el where, de dos cambios a la vez solo uno encuentra la fila.
    { ...where, status: current.status },
    { status, publishedAt: isFirstPublication ? new Date() : undefined },
  )
  if (!job) throw new AppError('INVALID_JOB_STATUS')
  return toJobOffer(job)
}

// Toma la oferta hasta el final de la transacción y cuenta sus postulaciones. Espera a quien esté
// postulando: sin el bloqueo no se cuenta esa postulación.
async function lockOwnJob(tx: Prisma.TransactionClient, userId: string, id: string) {
  const [job] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM job_offers
    WHERE id = ${id} AND deleted_at IS NULL
      AND employer_id = (SELECT id FROM employer_profiles WHERE user_id = ${userId})
    FOR UPDATE`
  if (!job) throw new AppError('NOT_FOUND')
  return tx.application.count({ where: { jobOfferId: id } })
}

export function replaceQuestions(
  userId: string,
  id: string,
  { questions }: JobQuestionsInput,
): Promise<JobOfferForEmployer> {
  return prisma.$transaction(async (tx) => {
    if ((await lockOwnJob(tx, userId, id)) > 0) throw new AppError('QUESTIONS_LOCKED')
    await tx.jobQuestion.deleteMany({ where: { jobOfferId: id } })
    await tx.jobQuestion.createMany({
      data: questions.map((question, index) => ({
        ...question,
        jobOfferId: id,
        position: index + 1,
      })),
    })
    return toJobOffer(await tx.jobOffer.findUniqueOrThrow({ where: { id }, select: jobFields }))
  })
}

// Nadie podrá responderles después: la oferta borrada les responde con un rechazo.
async function rejectPending(tx: Prisma.TransactionClient, jobOfferId: string, employerId: string) {
  // Espera a quien se esté retirando o siendo aceptado, que así queda fuera.
  const pending = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM applications
    WHERE job_offer_id = ${jobOfferId}::uuid AND status = 'PENDING'
    FOR UPDATE`
  for (const { id } of pending) await applyTransition(tx, id, 'REJECT')
  await tx.applicationReview.createMany({
    data: pending.map(({ id }) => ({ applicationId: id, employerId, decision: 'REJECT' as const })),
  })
}

export async function deleteJob(userId: string, id: string): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      // Borrar una oferta con postulaciones daría un 500 por la clave foránea.
      if ((await lockOwnJob(tx, userId, id)) === 0) {
        await tx.jobOffer.delete({ where: { id } })
        return
      }
      const { employerId } = await tx.jobOffer.update({
        where: { id },
        data: { status: 'CLOSED', deletedAt: new Date() },
        select: { employerId: true },
      })
      await rejectPending(tx, id, employerId)
    },
    // Con cientos de personas esperando, los 5 s por defecto no alcanzan.
    { timeout: 30_000 },
  )
}
