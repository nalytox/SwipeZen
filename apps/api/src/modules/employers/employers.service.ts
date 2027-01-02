import type { EmployerPublic, ImageShape } from '@swipzen/shared/common'
import type { EmployerProfile, EmployerProfileInput } from '@swipzen/shared/employer'
import type { File, Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { logger } from '../../lib/logger'
import { prisma } from '../../lib/prisma'
import { discardUpload, saveUpload, storage } from '../../storage'

const publicFields = {
  id: true,
  companyName: true,
  description: true,
  city: true,
  country: true,
  website: true,
  logoFileId: true,
  imageFileId: true,
  imageShape: true,
} satisfies Prisma.EmployerProfileSelect

const ownFields = {
  ...publicFields,
  contactEmail: true,
  phone: true,
} satisfies Prisma.EmployerProfileSelect

export async function getOwnProfile(userId: string): Promise<EmployerProfile> {
  const profile = await prisma.employerProfile.findUnique({ where: { userId }, select: ownFields })
  if (!profile) throw new AppError('NOT_FOUND', { message: 'Completa el perfil de tu empresa.' })
  return profile
}

export async function saveOwnProfile(
  userId: string,
  input: EmployerProfileInput,
): Promise<EmployerProfile> {
  return prisma.$transaction(async (tx) => {
    // Con el bloqueo, de dos guardados a la vez el segundo lee el nombre que dejó el primero.
    const [previous] = await tx.$queryRaw<{ companyName: string }[]>`
      SELECT company_name AS "companyName" FROM employer_profiles
      WHERE user_id = ${userId}::uuid FOR NO KEY UPDATE`
    const profile = await tx.employerProfile.upsert({
      where: { userId },
      create: { ...input, userId },
      update: input,
      select: ownFields,
    })
    // Una oferta copia el nombre al crearse. La que lleva otro a propósito lo conserva.
    if (previous && previous.companyName !== profile.companyName) {
      await tx.jobOffer.updateMany({
        where: { employerId: profile.id, companyName: previous.companyName },
        data: { companyName: profile.companyName },
      })
    }
    return profile
  })
}

async function saveFile(
  userId: string,
  kind: 'LOGO' | 'COMPANY_IMAGE',
  { buffer, mimetype: mime, originalname: originalName }: Express.Multer.File,
): Promise<File> {
  // Antes de guardar el archivo: sin perfil quedaría huérfano.
  await getOwnProfile(userId)
  return saveUpload({ ownerUserId: userId, kind, buffer, mime, originalName })
}

async function changeFile(
  userId: string,
  relation: 'logoFile' | 'imageFile',
  data: Prisma.EmployerProfileUncheckedUpdateInput,
): Promise<EmployerProfile> {
  const { profile, previous } = await prisma.$transaction(async (tx) => {
    // Sin el bloqueo, dos subidas a la vez leen el mismo archivo anterior y una queda huérfana.
    await tx.$queryRaw`SELECT 1 FROM employer_profiles WHERE user_id = ${userId}::uuid FOR UPDATE`
    const { [relation]: previous } = await tx.employerProfile.findUniqueOrThrow({
      where: { userId },
      select: { logoFile: true, imageFile: true },
    })
    const profile = await tx.employerProfile.update({ where: { userId }, data, select: ownFields })
    if (previous) await tx.file.delete({ where: { id: previous.id } })
    return { profile, previous }
  })
  if (previous) {
    const { storageKey } = previous
    await storage.delete(storageKey).catch((err: unknown) => {
      logger.error({ err, storageKey }, 'No se pudo borrar el archivo anterior de una empresa')
    })
  }
  return profile
}

async function attachFile(
  userId: string,
  uploaded: File,
  relation: 'logoFile' | 'imageFile',
  data: Prisma.EmployerProfileUncheckedUpdateInput,
): Promise<EmployerProfile> {
  try {
    return await changeFile(userId, relation, data)
  } catch (err) {
    await discardUpload(uploaded)
    throw err
  }
}

export async function replaceLogo(
  userId: string,
  file: Express.Multer.File,
): Promise<EmployerProfile> {
  const logo = await saveFile(userId, 'LOGO', file)
  return attachFile(userId, logo, 'logoFile', { logoFileId: logo.id })
}

export async function replaceImage(
  userId: string,
  file: Express.Multer.File,
  imageShape: ImageShape,
): Promise<EmployerProfile> {
  const image = await saveFile(userId, 'COMPANY_IMAGE', file)
  return attachFile(userId, image, 'imageFile', { imageFileId: image.id, imageShape })
}

export async function removeImage(userId: string): Promise<EmployerProfile> {
  await getOwnProfile(userId)
  return changeFile(userId, 'imageFile', { imageFileId: null, imageShape: null })
}

export async function getPublicProfile(id: string): Promise<EmployerPublic> {
  const profile = await prisma.employerProfile.findUnique({ where: { id }, select: publicFields })
  if (!profile) throw new AppError('NOT_FOUND')
  return profile
}
