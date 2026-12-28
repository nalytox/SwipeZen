import type { MatchDetail } from '@swipzen/shared/common'
import type { CreateMatchInput } from '@swipzen/shared/employer'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { applyTransition } from '../applications/application-status'

const matchFields = {
  id: true,
  createdAt: true,
  jobOffer: { select: { id: true, title: true } },
} satisfies Prisma.MatchSelect

// El contacto de la empresa es el de su perfil, nunca el email de la cuenta (D-020).
const employerDetailFields = {
  ...matchFields,
  employer: { select: { companyName: true, logoFileId: true, contactEmail: true, phone: true } },
} satisfies Prisma.MatchSelect

type MatchRow = Prisma.MatchGetPayload<{ select: typeof matchFields }>

function toSummary(
  { id, createdAt, jobOffer }: MatchRow,
  name: string,
  avatarFileId: string | null,
) {
  return { id, createdAt: createdAt.toISOString(), jobOffer, counterpart: { name, avatarFileId } }
}

function withEmployer({
  employer,
  ...match
}: Prisma.MatchGetPayload<{ select: typeof employerDetailFields }>): MatchDetail {
  return {
    ...toSummary(match, employer.companyName, employer.logoFileId),
    counterpartContact: { email: employer.contactEmail, phone: employer.phone },
  }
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
    return withEmployer(match)
  })
}
