import { InstantSchema, type FeedFilters, type FeedQuery } from '@swipzen/shared/candidate'
import {
  comunasWithin,
  type JobOfferCard,
  type JobOfferPublic,
  type JobStatus,
  type Paginated,
  type SwipeDirection,
} from '@swipzen/shared/common'
import { z } from 'zod'
import { Prisma } from '../../generated/prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

const PAGE_SIZE = 10

// Con select, una columna nueva o interna no llega a la respuesta.
export const cardFields = {
  id: true,
  title: true,
  companyName: true,
  imageFileId: true,
  location: true,
  modality: true,
  contractType: true,
  category: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  summary: true,
  publishedAt: true,
  employer: { select: { logoFileId: true, imageFileId: true, imageShape: true } },
} satisfies Prisma.JobOfferSelect

const publicFields = {
  ...cardFields,
  workSchedule: true,
  experienceLevel: true,
  educationLevel: true,
  language: true,
  isInclusive: true,
  sectionExperience: true,
  sectionProfile: true,
  sectionResponsibilities: true,
  sectionBenefits: true,
  employer: {
    select: {
      id: true,
      companyName: true,
      description: true,
      city: true,
      country: true,
      website: true,
      logoFileId: true,
      imageFileId: true,
      imageShape: true,
    },
  },
  questions: {
    select: { id: true, text: true, position: true, isRequired: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.JobOfferSelect

const openJob = { status: 'ACTIVE', deletedAt: null } satisfies Prisma.JobOfferWhereInput

type CardRow = Prisma.JobOfferGetPayload<{ select: typeof cardFields }>

export function toCard({ employer, publishedAt, ...job }: CardRow): JobOfferCard {
  return {
    ...job,
    logoFileId: employer.logoFileId,
    companyImageFileId: employer.imageFileId,
    companyImageShape: employer.imageShape,
    publishedAt: publishedAt?.toISOString() ?? null,
  }
}

function normalizeCompany(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
}

// Se compara aquí porque en Postgres el resultado cambia con la codificación de cada base (C-09).
async function currentEmployerNames(userId: string): Promise<string[]> {
  const experiences = await prisma.candidateExperience.findMany({
    where: { candidate: { userId }, endDate: null },
    select: { company: true },
  })
  if (experiences.length === 0) return []
  const current = new Set(experiences.map(({ company }) => normalizeCompany(company)))
  const offers = await prisma.jobOffer.groupBy({ by: ['companyName'], where: openJob })
  return offers
    .map(({ companyName }) => companyName)
    .filter((name) => current.has(normalizeCompany(name)))
}

async function feedWhere(userId: string, filters: FeedFilters): Promise<Prisma.JobOfferWhereInput> {
  const and: Prisma.JobOfferWhereInput[] = []
  if (filters.salaryFrom) {
    // Compara con el sueldo más alto publicado, y no convierte monedas.
    and.push({
      salaryCurrency: filters.salaryCurrency,
      OR: [
        { salaryMax: { gte: filters.salaryFrom } },
        { salaryMax: null, salaryMin: { gte: filters.salaryFrom } },
      ],
    })
  }
  if (filters.withSalary) {
    and.push({ OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }] })
  }
  if (filters.distanceKm && filters.comunaCode) {
    and.push({
      OR: [
        { modality: 'REMOTE' },
        { comunaCode: { in: comunasWithin(filters.comunaCode, filters.distanceKm) } },
      ],
    })
  }
  if (filters.educationLevel) {
    and.push({ OR: [{ educationLevel: filters.educationLevel }, { educationLevel: null }] })
  }
  if (filters.hideCurrentEmployer) {
    and.push({ companyName: { notIn: await currentEmployerNames(userId) } })
  }
  // Con el id a mano Postgres sabe cuántos swipes hay y no compara cada oferta con cada uno.
  const candidate = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: { id: true },
  })
  return {
    ...openJob,
    // Sin perfil no hay swipes; un id undefined contaría los de todas las personas.
    swipes: candidate ? { none: { candidateId: candidate.id } } : undefined,
    modality: { in: filters.modality },
    category: filters.category,
    workSchedule: filters.workSchedule,
    contractType: filters.contractType,
    experienceLevel: filters.experienceLevel,
    language: filters.language === 'NONE' ? null : filters.language,
    isInclusive: filters.inclusive || undefined,
    publishedAt: { gte: filters.publishedAfter },
    AND: and,
  }
}

const CursorSchema = z.tuple([InstantSchema, z.uuid()])

// Guarda los valores y no solo el id: al pedir la página siguiente, esa oferta puede no existir.
function encodeCursor({ publishedAt, id }: JobOfferCard): string {
  return Buffer.from(JSON.stringify([publishedAt, id])).toString('base64url')
}

function decodeCursor(cursor: string) {
  try {
    const json: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    const [publishedAt, id] = CursorSchema.parse(json)
    return { publishedAt, id }
  } catch {
    throw new AppError('VALIDATION_ERROR', {
      details: [{ path: 'cursor', message: 'El cursor no es válido.' }],
    })
  }
}

function afterCursor(cursor: string): Prisma.JobOfferWhereInput {
  const { publishedAt, id } = decodeCursor(cursor)
  return { OR: [{ publishedAt: { lt: publishedAt } }, { publishedAt, id: { lt: id } }] }
}

export async function listJobs(
  userId: string,
  { cursor, ...filters }: FeedQuery,
): Promise<Paginated<JobOfferCard>> {
  const where = await feedWhere(userId, filters)
  const rows = await prisma.jobOffer.findMany({
    where: cursor === undefined ? where : { AND: [where, afterCursor(cursor)] },
    select: cardFields,
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    // Una de más para saber si queda otra página.
    take: PAGE_SIZE + 1,
  })
  const items = rows.slice(0, PAGE_SIZE).map(toCard)
  const last = items.at(-1)
  return { items, nextCursor: last && rows.length > PAGE_SIZE ? encodeCursor(last) : null }
}

export async function countJobs(userId: string, filters: FeedFilters): Promise<number> {
  return prisma.jobOffer.count({ where: await feedWhere(userId, filters) })
}

export async function getJob(id: string): Promise<JobOfferPublic> {
  const job = await prisma.jobOffer.findFirst({ where: { id, ...openJob }, select: publicFields })
  if (!job) throw new AppError('NOT_FOUND')
  return { ...job, ...toCard(job), employer: job.employer }
}

export async function swipeJob(
  userId: string,
  jobOfferId: string,
  direction: SwipeDirection,
): Promise<void> {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: { id: true },
  })
  if (!candidate) {
    throw new AppError('PROFILE_INCOMPLETE', {
      message: 'Completa tu perfil para guardar tus decisiones.',
    })
  }
  await prisma
    .$transaction(async (tx) => {
      // Espera a quien la esté pausando o borrando: sin el bloqueo quedaría un swipe de más o un 500.
      const [job] = await tx.$queryRaw<{ status: JobStatus }[]>`
        SELECT status FROM job_offers
        WHERE id = ${jobOfferId}::uuid AND deleted_at IS NULL AND published_at IS NOT NULL
        FOR SHARE`
      if (!job) throw new AppError('NOT_FOUND')
      if (job.status !== 'ACTIVE') throw new AppError('JOB_NOT_OPEN')
      await tx.jobSwipe.create({ data: { candidateId: candidate.id, jobOfferId, direction } })
    })
    .catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppError('ALREADY_SWIPED')
      }
      throw err
    })
}
