import type {
  CandidateProfile,
  CandidateProfileInput,
  Education,
  EducationInput,
  Experience,
  ExperienceInput,
} from '@swipzen/shared/candidate'
import type { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

const experienceFields = {
  id: true,
  company: true,
  position: true,
  startDate: true,
  endDate: true,
  description: true,
} satisfies Prisma.CandidateExperienceSelect

const educationFields = {
  id: true,
  institution: true,
  degree: true,
  field: true,
  startDate: true,
  endDate: true,
} satisfies Prisma.CandidateEducationSelect

const newestFirst = [
  { startDate: 'desc' },
  { createdAt: 'desc' },
] satisfies Prisma.CandidateExperienceOrderByWithRelationInput[] &
  Prisma.CandidateEducationOrderByWithRelationInput[]

const profileFields = {
  id: true,
  firstName: true,
  lastName: true,
  phone: true,
  comunaCode: true,
  city: true,
  region: true,
  country: true,
  profession: true,
  areaOfInterest: true,
  skills: true,
  bio: true,
  photoFileId: true,
  experiences: { select: experienceFields, orderBy: newestFirst },
  educations: { select: educationFields, orderBy: newestFirst },
} satisfies Prisma.CandidateProfileSelect

// Un 'AAAA-MM-DD' se lee como medianoche UTC, y toISOString también es UTC: el día no se corre.
function toRow<T extends { startDate: string; endDate: string | null }>(input: T) {
  return {
    ...input,
    startDate: new Date(input.startDate),
    endDate: input.endDate === null ? null : new Date(input.endDate),
  }
}

function toView<T extends { startDate: Date; endDate: Date | null }>(row: T) {
  return {
    ...row,
    startDate: row.startDate.toISOString().slice(0, 10),
    endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
  }
}

function profileMissing() {
  return new AppError('NOT_FOUND', { message: 'Completa tu perfil.' })
}

export async function ownProfileId(userId: string): Promise<string> {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: { id: true },
  })
  if (!profile) throw profileMissing()
  return profile.id
}

export async function getOwnProfile(userId: string): Promise<CandidateProfile> {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: profileFields,
  })
  if (!profile) throw profileMissing()
  return {
    ...profile,
    experiences: profile.experiences.map(toView),
    educations: profile.educations.map(toView),
  }
}

export async function saveOwnProfile(
  userId: string,
  input: CandidateProfileInput,
): Promise<CandidateProfile> {
  // Con las listas en el select, Prisma no usa ON CONFLICT y dos primeros PUT a la vez chocan.
  await prisma.candidateProfile.upsert({
    where: { userId },
    create: { ...input, userId },
    update: input,
    select: { id: true },
  })
  return getOwnProfile(userId)
}

// Quien postula llega completo a la lista de la empresa: sin un tope, un solo perfil la hace enorme.
const MAX_PER_LIST = 50

function checkRoom(count: number): void {
  if (count < MAX_PER_LIST) return
  throw new AppError('VALIDATION_ERROR', {
    message: `Ya llegaste al máximo de ${MAX_PER_LIST}. Elimina una para agregar otra.`,
  })
}

export async function listExperiences(userId: string): Promise<Experience[]> {
  const rows = await prisma.candidateExperience.findMany({
    where: { candidate: { userId } },
    select: experienceFields,
    orderBy: newestFirst,
  })
  return rows.map(toView)
}

export async function createExperience(
  userId: string,
  input: ExperienceInput,
): Promise<Experience> {
  const candidateId = await ownProfileId(userId)
  checkRoom(await prisma.candidateExperience.count({ where: { candidateId } }))
  const row = await prisma.candidateExperience.create({
    data: { ...toRow(input), candidateId },
    select: experienceFields,
  })
  return toView(row)
}

export async function updateExperience(
  userId: string,
  id: string,
  input: ExperienceInput,
): Promise<Experience> {
  const [row] = await prisma.candidateExperience.updateManyAndReturn({
    where: { id, candidate: { userId } },
    data: toRow(input),
    select: experienceFields,
  })
  if (!row) throw new AppError('NOT_FOUND')
  return toView(row)
}

export async function deleteExperience(userId: string, id: string): Promise<void> {
  const { count } = await prisma.candidateExperience.deleteMany({
    where: { id, candidate: { userId } },
  })
  if (count === 0) throw new AppError('NOT_FOUND')
}

export async function listEducations(userId: string): Promise<Education[]> {
  const rows = await prisma.candidateEducation.findMany({
    where: { candidate: { userId } },
    select: educationFields,
    orderBy: newestFirst,
  })
  return rows.map(toView)
}

export async function createEducation(userId: string, input: EducationInput): Promise<Education> {
  const candidateId = await ownProfileId(userId)
  checkRoom(await prisma.candidateEducation.count({ where: { candidateId } }))
  const row = await prisma.candidateEducation.create({
    data: { ...toRow(input), candidateId },
    select: educationFields,
  })
  return toView(row)
}

export async function updateEducation(
  userId: string,
  id: string,
  input: EducationInput,
): Promise<Education> {
  const [row] = await prisma.candidateEducation.updateManyAndReturn({
    where: { id, candidate: { userId } },
    data: toRow(input),
    select: educationFields,
  })
  if (!row) throw new AppError('NOT_FOUND')
  return toView(row)
}

export async function deleteEducation(userId: string, id: string): Promise<void> {
  const { count } = await prisma.candidateEducation.deleteMany({
    where: { id, candidate: { userId } },
  })
  if (count === 0) throw new AppError('NOT_FOUND')
}
