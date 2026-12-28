import type { MatchDetail, MatchSummary, Paginated, Role } from '@swipzen/shared/common'
import type { CreateMatchInput, MatchesQuery } from '@swipzen/shared/employer'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import type { AuthenticatedUser } from '../../lib/jwt'
import { prisma } from '../../lib/prisma'
import { applyTransition } from '../applications/application-status'

const matchFields = {
  id: true,
  createdAt: true,
  jobOffer: { select: { id: true, title: true, companyName: true } },
} satisfies Prisma.MatchSelect

const PAGE_SIZE = 20

// Cada select trae solo lo de la otra parte; el contacto va aparte para que la lista no lo lea.
const employerFields = {
  ...matchFields,
  employer: { select: { logoFileId: true } },
} satisfies Prisma.MatchSelect

const candidateFields = {
  ...matchFields,
  candidate: { select: { firstName: true, lastName: true, photoFileId: true } },
} satisfies Prisma.MatchSelect

// El contacto de la empresa es el de su perfil, nunca el email de la cuenta (D-020).
const employerDetailFields = {
  ...matchFields,
  employer: { select: { ...employerFields.employer.select, contactEmail: true, phone: true } },
} satisfies Prisma.MatchSelect

const candidateDetailFields = {
  ...matchFields,
  candidate: {
    select: {
      ...candidateFields.candidate.select,
      phone: true,
      user: { select: { email: true } },
    },
  },
} satisfies Prisma.MatchSelect

type MatchRow = Prisma.MatchGetPayload<{ select: typeof matchFields }>

function toSummary(
  { id, createdAt, jobOffer }: MatchRow,
  name: string,
  avatarFileId: string | null,
): MatchSummary {
  return {
    id,
    createdAt: createdAt.toISOString(),
    jobOffer: { id: jobOffer.id, title: jobOffer.title },
    counterpart: { name, avatarFileId },
  }
}

function fromEmployer({
  employer,
  ...match
}: Prisma.MatchGetPayload<{ select: typeof employerFields }>): MatchSummary {
  // El nombre que vio en la tarjeta: el de la oferta puede no ser el del perfil.
  return toSummary(match, match.jobOffer.companyName, employer.logoFileId)
}

function fromCandidate({
  candidate,
  ...match
}: Prisma.MatchGetPayload<{ select: typeof candidateFields }>): MatchSummary {
  return toSummary(match, `${candidate.firstName} ${candidate.lastName}`, candidate.photoFileId)
}

function employerDetail(
  match: Prisma.MatchGetPayload<{ select: typeof employerDetailFields }>,
): MatchDetail {
  const { contactEmail, phone } = match.employer
  return { ...fromEmployer(match), counterpartContact: { email: contactEmail, phone } }
}

function candidateDetail(
  match: Prisma.MatchGetPayload<{ select: typeof candidateDetailFields }>,
): MatchDetail {
  const { user, phone } = match.candidate
  return { ...fromCandidate(match), counterpartContact: { email: user.email, phone } }
}

function participant(userId: string, role: Role): Prisma.MatchWhereInput {
  return role === 'CANDIDATE' ? { candidate: { userId } } : { employer: { userId } }
}

export async function confirm(
  userId: string,
  { applicationId }: CreateMatchInput,
): Promise<MatchDetail> {
  return prisma.$transaction(async (tx) => {
    // applyTransition no revisa de quién es (C-01).
    const own = await tx.application.findFirst({
      where: { id: applicationId, candidate: { userId } },
      select: { jobOffer: { select: { employerId: true } } },
    })
    if (!own) throw new AppError('NOT_FOUND')
    const { candidateId, jobOfferId } = await applyTransition(tx, applicationId, 'CONFIRM_MATCH')
    const match = await tx.match.create({
      data: { applicationId, candidateId, jobOfferId, employerId: own.jobOffer.employerId },
      select: employerDetailFields,
    })
    return employerDetail(match)
  })
}

export async function list(
  { id: userId, role }: AuthenticatedUser,
  { cursor }: MatchesQuery,
): Promise<Paginated<MatchSummary>> {
  const page = {
    where: participant(userId, role),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    // Un Match no cambia ni se borra: su id basta como cursor.
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    // Una de más para saber si queda otra página.
    take: PAGE_SIZE + 1,
  } satisfies Prisma.MatchFindManyArgs
  const rows =
    role === 'CANDIDATE'
      ? (await prisma.match.findMany({ ...page, select: employerFields })).map(fromEmployer)
      : (await prisma.match.findMany({ ...page, select: candidateFields })).map(fromCandidate)
  const items = rows.slice(0, PAGE_SIZE)
  const last = items.at(-1)
  return { items, nextCursor: last && rows.length > PAGE_SIZE ? last.id : null }
}

export async function get(
  { id: userId, role }: AuthenticatedUser,
  id: string,
): Promise<MatchDetail> {
  const where = { id, ...participant(userId, role) }
  if (role === 'CANDIDATE') {
    const match = await prisma.match.findFirst({ where, select: employerDetailFields })
    if (match) return employerDetail(match)
  } else {
    const match = await prisma.match.findFirst({ where, select: candidateDetailFields })
    if (match) return candidateDetail(match)
  }
  throw new AppError('NOT_FOUND')
}
