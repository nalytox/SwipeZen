import type { ApplicationStatus, FileKind } from '@swipzen/shared/common'
import type { File } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import type { AuthenticatedUser } from '../../lib/jwt'
import { prisma } from '../../lib/prisma'
import { storage } from '../../storage'

const PUBLIC_KINDS: readonly FileKind[] = ['LOGO', 'COMPANY_IMAGE', 'JOB_IMAGE']
const VISIBLE_STATUSES: ApplicationStatus[] = ['PENDING', 'ACCEPTED', 'MATCH']

// D-008: manda el estado de la postulación; el de la oferta, aunque esté borrada, no influye.
async function isVisibleToEmployer({ id, kind }: File, user: AuthenticatedUser): Promise<boolean> {
  if (user.role !== 'EMPLOYER') return false
  const application = await prisma.application.findFirst({
    where: {
      status: { in: VISIBLE_STATUSES },
      jobOffer: { employer: { userId: user.id } },
      ...(kind === 'CV' ? { resume: { fileId: id } } : { candidate: { photoFileId: id } }),
    },
    select: { id: true },
  })
  return application !== null
}

export async function openFile(id: string, user: AuthenticatedUser | undefined) {
  const file = await prisma.file.findUnique({ where: { id } })
  if (!file) throw new AppError('NOT_FOUND')
  const isPublic = PUBLIC_KINDS.includes(file.kind)
  if (!isPublic) {
    if (!user) throw new AppError('UNAUTHENTICATED')
    if (user.id !== file.ownerUserId && !(await isVisibleToEmployer(file, user))) {
      throw new AppError('FORBIDDEN')
    }
  }
  return { file, isPublic, stream: await storage.getStream(file.storageKey) }
}
