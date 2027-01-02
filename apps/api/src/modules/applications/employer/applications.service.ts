import { InstantSchema } from '@swipzen/shared/candidate'
import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import type { ApplicantsQuery, ReviewInput } from '@swipzen/shared/employer'
import { z } from 'zod'
import { Prisma } from '../../../generated/prisma/client'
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

const CursorSchema = z.tuple([InstantSchema, z.uuid()])

// Guarda los valores y no la posición: la última de la página puede cambiar de estado entre medio.
function encodeCursor({ submittedAt, id }: ApplicationForEmployer): string {
  return Buffer.from(JSON.stringify([submittedAt, id])).toString('base64url')
}

function afterCursor(cursor: string): Prisma.ApplicationWhereInput {
  try {
    const json: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    const [submittedAt, id] = CursorSchema.parse(json)
    return { OR: [{ submittedAt: { gt: submittedAt } }, { submittedAt, id: { gt: id } }] }
  } catch {
    throw new AppError('VALIDATION_ERROR', {
      details: [{ path: 'cursor', message: 'El cursor no es válido.' }],
    })
  }
}

export async function listApplicants(
  userId: string,
  jobOfferId: string,
  { status, cursor }: ApplicantsQuery,
): Promise<Paginated<ApplicationForEmployer>> {
  const job = await prisma.jobOffer.findFirst({
    where: { id: jobOfferId, deletedAt: null, employer: { userId } },
    select: { id: true },
  })
  if (!job) throw new AppError('NOT_FOUND')
  const rows = await prisma.application.findMany({
    where: { jobOfferId, status, ...(cursor !== undefined && afterCursor(cursor)) },
    select: applicationFields,
    orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    // Una de más para saber si queda otra página.
    take: PAGE_SIZE + 1,
  })
  const items = rows.slice(0, PAGE_SIZE).map(toApplication)
  const last = items.at(-1)
  return { items, nextCursor: last && rows.length > PAGE_SIZE ? encodeCursor(last) : null }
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
      select: { jobOffer: { select: { employerId: true } } },
    })
    if (!own) throw new AppError('NOT_FOUND')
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
