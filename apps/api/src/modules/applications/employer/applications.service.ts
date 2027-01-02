import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import type { ApplicantsQuery, ReviewInput } from '@swipzen/shared/employer'
import { Prisma } from '../../../generated/prisma/client'
import { decodeCursor, encodeCursor } from '../../../lib/cursor'
import { AppError } from '../../../lib/errors'
import { prisma } from '../../../lib/prisma'
import { applyTransition } from '../application-status'

const PAGE_SIZE = 10

const newestFirst = [
  { startDate: 'desc' },
  { createdAt: 'desc' },
] satisfies Prisma.CandidateExperienceOrderByWithRelationInput[] &
  Prisma.CandidateEducationOrderByWithRelationInput[]

// Sin phone ni user: el contacto del candidato recién se entrega con el Match (C-04).
const applicationFields = {
  id: true,
  status: true,
  submittedAt: true,
  decidedAt: true,
  coverLetter: true,
  resume: { select: { fileId: true } },
  answers: {
    select: { questionId: true, questionText: true, answer: true },
    orderBy: { question: { position: 'asc' } },
  },
  candidate: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      city: true,
      region: true,
      country: true,
      profession: true,
      areaOfInterest: true,
      skills: true,
      bio: true,
      photoFileId: true,
      experiences: {
        select: {
          id: true,
          company: true,
          position: true,
          startDate: true,
          endDate: true,
          description: true,
        },
        orderBy: newestFirst,
      },
      educations: {
        select: {
          id: true,
          institution: true,
          degree: true,
          field: true,
          startDate: true,
          endDate: true,
        },
        orderBy: newestFirst,
      },
    },
  },
  jobOffer: { select: { id: true, title: true } },
} satisfies Prisma.ApplicationSelect

type ApplicationRow = Prisma.ApplicationGetPayload<{ select: typeof applicationFields }>

function toDates<T extends { startDate: Date; endDate: Date | null }>(row: T) {
  return {
    ...row,
    startDate: row.startDate.toISOString().slice(0, 10),
    endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
  }
}

function toApplication({
  submittedAt,
  decidedAt,
  resume,
  candidate,
  ...application
}: ApplicationRow): ApplicationForEmployer {
  return {
    ...application,
    submittedAt: submittedAt.toISOString(),
    decidedAt: decidedAt?.toISOString() ?? null,
    resumeFileId: resume.fileId,
    candidate: {
      ...candidate,
      experiences: candidate.experiences.map(toDates),
      educations: candidate.educations.map(toDates),
    },
  }
}

function afterCursor(cursor: string, order: Prisma.SortOrder): Prisma.ApplicationWhereInput {
  const [submittedAt, id] = decodeCursor(cursor)
  const after = (value: string) => (order === 'asc' ? { gt: value } : { lt: value })
  return { OR: [{ submittedAt: after(submittedAt) }, { submittedAt, id: after(id) }] }
}

async function findPage(
  where: Prisma.ApplicationWhereInput,
  { status, cursor }: ApplicantsQuery,
  order: Prisma.SortOrder,
): Promise<Paginated<ApplicationForEmployer>> {
  const rows = await prisma.application.findMany({
    where: { ...where, status, ...(cursor !== undefined && afterCursor(cursor, order)) },
    select: applicationFields,
    orderBy: [{ submittedAt: order }, { id: order }],
    // Una de más para saber si queda otra página.
    take: PAGE_SIZE + 1,
  })
  const items = rows.slice(0, PAGE_SIZE).map(toApplication)
  const last = items.at(-1)
  return {
    items,
    nextCursor: last && rows.length > PAGE_SIZE ? encodeCursor(last.submittedAt, last.id) : null,
  }
}

export async function listApplicants(
  userId: string,
  jobOfferId: string,
  query: ApplicantsQuery,
): Promise<Paginated<ApplicationForEmployer>> {
  const job = await prisma.jobOffer.findFirst({
    where: { id: jobOfferId, deletedAt: null, employer: { userId } },
    select: { id: true },
  })
  if (!job) throw new AppError('NOT_FOUND')
  return findPage({ jobOfferId }, query, 'asc')
}

// Sin mirar deletedAt: borrada la oferta, quien fue aceptado todavía puede confirmar.
export async function listApplications(
  userId: string,
  query: ApplicantsQuery,
): Promise<Paginated<ApplicationForEmployer>> {
  return findPage({ jobOffer: { employer: { userId } } }, query, 'desc')
}

export async function getApplication(userId: string, id: string): Promise<ApplicationForEmployer> {
  // Sin mirar deletedAt: un Match no se pierde por borrar la oferta (D-008).
  const application = await prisma.application.findFirst({
    where: { id, jobOffer: { employer: { userId } } },
    select: applicationFields,
  })
  if (!application) throw new AppError('NOT_FOUND')
  return toApplication(application)
}

export async function reviewApplication(
  userId: string,
  id: string,
  { decision }: ReviewInput,
): Promise<ApplicationForEmployer> {
  await prisma.$transaction(async (tx) => {
    // applyTransition no revisa de quién es (C-01).
    const own = await tx.application.findFirst({
      where: { id, jobOffer: { employer: { userId } } },
      select: { jobOfferId: true, jobOffer: { select: { employerId: true } } },
    })
    if (!own) throw new AppError('NOT_FOUND')
    // Borrar la oferta también evalúa: sin esperarse, las dos transacciones quedan trabadas.
    await tx.$queryRaw`SELECT 1 FROM job_offers WHERE id = ${own.jobOfferId}::uuid FOR SHARE`
    // Antes que la transición: a una ya evaluada le corresponde ALREADY_REVIEWED, no INVALID_TRANSITION.
    await tx.applicationReview
      .create({ data: { applicationId: id, employerId: own.jobOffer.employerId, decision } })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new AppError('ALREADY_REVIEWED')
        }
        throw err
      })
    await applyTransition(tx, id, decision)
  })
  return getApplication(userId, id)
}
