import type { PendingOffer } from '@swipzen/shared/candidate'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { cardFields, toCard } from './feed.service'

function pendingWhere(userId: string): Prisma.JobSwipeWhereInput {
  return {
    direction: 'RIGHT',
    candidate: { userId },
    // Una retirada también cuenta: no se puede volver a postular a la misma oferta.
    jobOffer: { applications: { none: { candidate: { userId } } } },
  }
}

export async function listPending(userId: string): Promise<PendingOffer[]> {
  const swipes = await prisma.jobSwipe.findMany({
    where: pendingWhere(userId),
    select: { jobOffer: { select: { ...cardFields, status: true, deletedAt: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return swipes.map(({ jobOffer: { status, deletedAt, ...job } }) => ({
    offer: toCard(job),
    isOpen: status === 'ACTIVE' && deletedAt === null,
  }))
}

export async function discardPending(userId: string, jobOfferId: string): Promise<void> {
  const { count } = await prisma.jobSwipe.updateMany({
    where: { ...pendingWhere(userId), jobOfferId },
    data: { direction: 'LEFT' },
  })
  if (count === 0) throw new AppError('NOT_FOUND')
}
