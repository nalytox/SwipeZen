import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import type { Prisma } from '../../generated/prisma/client'
import { logger } from '../../lib/logger'
import { prisma } from '../../lib/prisma'
import { discardUpload, saveUpload, storage } from '../../storage'
import { getOwnProfile, ownProfileId } from './candidates.service'

const resumeFields = {
  id: true,
  fileId: true,
  isCurrent: true,
  createdAt: true,
  file: { select: { originalName: true, size: true } },
} satisfies Prisma.ResumeSelect

function toResume({
  file,
  createdAt,
  ...resume
}: Prisma.ResumeGetPayload<{ select: typeof resumeFields }>): Resume {
  return { ...resume, ...file, createdAt: createdAt.toISOString() }
}

async function saveAndAttach<T>(
  userId: string,
  kind: 'PHOTO' | 'CV',
  { buffer, mimetype: mime, originalname: originalName }: Express.Multer.File,
  attach: (tx: Prisma.TransactionClient, candidateId: string, fileId: string) => Promise<T>,
): Promise<T> {
  // Antes de guardar el archivo: sin perfil quedaría huérfano.
  const candidateId = await ownProfileId(userId)
  const file = await saveUpload({ ownerUserId: userId, kind, buffer, mime, originalName })
  try {
    return await prisma.$transaction(async (tx) => {
      // Sin el bloqueo, dos subidas a la vez parten de la misma versión anterior.
      await tx.$queryRaw`SELECT 1 FROM candidate_profiles WHERE id = ${candidateId}::uuid FOR UPDATE`
      return attach(tx, candidateId, file.id)
    })
  } catch (err) {
    await discardUpload(file)
    throw err
  }
}

export async function replacePhoto(
  userId: string,
  file: Express.Multer.File,
): Promise<CandidateProfile> {
  const previous = await saveAndAttach(userId, 'PHOTO', file, async (tx, id, photoFileId) => {
    const { photoFile } = await tx.candidateProfile.findUniqueOrThrow({
      where: { id },
      select: { photoFile: true },
    })
    await tx.candidateProfile.update({ where: { id }, data: { photoFileId } })
    if (photoFile) await tx.file.delete({ where: { id: photoFile.id } })
    return photoFile
  })
  if (previous) {
    const { storageKey } = previous
    await storage.delete(storageKey).catch((err: unknown) => {
      logger.error({ err, storageKey }, 'No se pudo borrar el archivo de la foto anterior')
    })
  }
  return getOwnProfile(userId)
}

export async function addResume(userId: string, file: Express.Multer.File): Promise<Resume> {
  return saveAndAttach(userId, 'CV', file, async (tx, candidateId, fileId) => {
    // La versión anterior no se borra: una postulación puede apuntar a ella.
    await tx.resume.updateMany({
      where: { candidateId, isCurrent: true },
      data: { isCurrent: false },
    })
    const resume = await tx.resume.create({
      data: { candidateId, fileId, isCurrent: true },
      select: resumeFields,
    })
    return toResume(resume)
  })
}

export async function listResumes(userId: string): Promise<Resume[]> {
  const resumes = await prisma.resume.findMany({
    where: { candidate: { userId } },
    select: resumeFields,
    orderBy: { createdAt: 'desc' },
  })
  return resumes.map(toResume)
}
