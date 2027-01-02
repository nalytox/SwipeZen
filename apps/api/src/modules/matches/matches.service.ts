import type { MatchDetail, Paginated, Role } from '@swipzen/shared/common'
import type { CreateMatchInput, MatchesQuery } from '@swipzen/shared/employer'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import type { AuthenticatedUser } from '../../lib/jwt'
import { prisma } from '../../lib/prisma'
import { applyTransition } from '../applications/application-status'

const PAGE_SIZE = 20

const matchFields = {
  id: true,
  createdAt: true,
  applicationId: true,
  jobOffer: { select: { id: true, title: true, companyName: true } },
} satisfies Prisma.MatchSelect

// El contacto de la empresa es el de su perfil, nunca el email de la cuenta (D-020).
const employerFields = {
  ...matchFields,
  employer: { select: { logoFileId: true, contactEmail: true, phone: true } },
} satisfies Prisma.MatchSelect

const candidateFields = {
  ...matchFields,
  candidate: {
    select: {
      firstName: true,
      lastName: true,
      photoFileId: true,
      phone: true,
      user: { select: { email: true } },
    },
  },
} satisfies Prisma.MatchSelect

function toDetail(
  {
    id,
    createdAt,
    applicationId,
    jobOffer,
  }: Prisma.MatchGetPayload<{ select: typeof matchFields }>,
  counterpart: MatchDetail['counterpart'],
  counterpartContact: MatchDetail['counterpartContact'],
): MatchDetail {
  return {
    id,
    createdAt: createdAt.toISOString(),
    applicationId,
    jobOffer: { id: jobOffer.id, title: jobOffer.title },
    counterpart,
    counterpartContact,
  }
}

function fromEmployer({
  employer: { logoFileId, contactEmail, phone },
  ...match
}: Prisma.MatchGetPayload<{ select: typeof employerFields }>): MatchDetail {
  // El nombre que vio en la tarjeta: el de la oferta puede no ser el del perfil.
  const name = match.jobOffer.companyName
  return toDetail(match, { name, avatarFileId: logoFileId }, { email: contactEmail, phone })
}

function fromCandidate({
  candidate: { firstName, lastName, photoFileId, phone, user },
  ...match
}: Prisma.MatchGetPayload<{ select: typeof candidateFields }>): MatchDetail {
  const name = `${firstName} ${lastName}`
  return toDetail(match, { name, avatarFileId: photoFileId }, { email: user.email, phone })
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
      select: employerFields,
    })
    return fromEmployer(match)
  })
}

export async function list(
  { id: userId, role }: AuthenticatedUser,
  { cursor, jobOfferId }: MatchesQuery,
): Promise<Paginated<MatchDetail>> {
  const page = {
    where: { ...participant(userId, role), jobOfferId },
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
    const match = await prisma.match.findFirst({ where, select: employerFields })
    if (match) return fromEmployer(match)
  } else {
    const match = await prisma.match.findFirst({ where, select: candidateFields })
    if (match) return fromCandidate(match)
  }
  throw new AppError('NOT_FOUND')
}
