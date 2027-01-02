import type {
  ApplicationAnswer,
  ApplicationInput,
  ApplicationsQuery,
} from '@swipzen/shared/candidate'
import {
  isProfileComplete,
  type ApplicationForCandidate,
  type JobStatus,
} from '@swipzen/shared/common'
import { Prisma } from '../../../generated/prisma/client'
import { AppError } from '../../../lib/errors'
import { prisma } from '../../../lib/prisma'
import { cardFields, toCard } from '../../feed/feed.service'
import { applyTransition } from '../application-status'

// Con select, una columna nueva o interna no llega a la respuesta.
const applicationFields = {
  id: true,
  status: true,
  submittedAt: true,
  decidedAt: true,
  jobOffer: { select: cardFields },
} satisfies Prisma.ApplicationSelect

type ApplicationRow = Prisma.ApplicationGetPayload<{ select: typeof applicationFields }>

function toApplication({
  submittedAt,
  decidedAt,
  jobOffer,
  ...application
}: ApplicationRow): ApplicationForCandidate {
  return {
    ...application,
    submittedAt: submittedAt.toISOString(),
    decidedAt: decidedAt?.toISOString() ?? null,
    jobOffer: toCard(jobOffer),
  }
}

async function readyCandidate(tx: Prisma.TransactionClient, userId: string) {
  const profile = await tx.candidateProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      city: true,
      country: true,
      profession: true,
      resumes: { where: { isCurrent: true }, select: { id: true } },
    },
  })
  if (!profile || !isProfileComplete(profile)) throw new AppError('PROFILE_INCOMPLETE')
  const [resume] = profile.resumes
  if (!resume) throw new AppError('RESUME_REQUIRED')
  return { candidateId: profile.id, resumeId: resume.id }
}

async function checkedAnswers(
  tx: Prisma.TransactionClient,
  jobOfferId: string,
  answers: ApplicationAnswer[],
) {
  const questions = await tx.jobQuestion.findMany({
    where: { jobOfferId },
    select: { id: true, text: true, isRequired: true },
    orderBy: { position: 'asc' },
  })
  const textById = new Map(questions.map(({ id, text }) => [id, text]))
  const answered = new Set(answers.map(({ questionId }) => questionId))
  const details = questions
    .filter(({ id, isRequired }) => isRequired && !answered.has(id))
    .map(({ text }) => ({ path: 'answers', message: `Falta responder: ${text}` }))
  const rows = answers.flatMap(({ questionId, answer }, index) => {
    const questionText = textById.get(questionId)
    if (questionText !== undefined) return [{ questionId, questionText, answer }]
    details.push({
      path: `answers.${index}.questionId`,
      message: 'Esta pregunta no es de la oferta.',
    })
    return []
  })
  if (details.length > 0) throw new AppError('VALIDATION_ERROR', { details })
  return rows
}

export async function apply(
  userId: string,
  { jobOfferId, answers, coverLetter }: ApplicationInput,
): Promise<ApplicationForCandidate> {
  return prisma.$transaction(async (tx) => {
    // Espera a quien la esté pausando, borrando o cambiando sus preguntas.
    const [job] = await tx.$queryRaw<{ status: JobStatus }[]>`
      SELECT status FROM job_offers
      WHERE id = ${jobOfferId}::uuid AND deleted_at IS NULL AND published_at IS NOT NULL
      FOR SHARE`
    // Antes que el resto: a quien ya postuló le sirve más saber eso, aunque la hayan borrado.
    const previous = await tx.application.count({ where: { jobOfferId, candidate: { userId } } })
    if (previous > 0) throw new AppError('APPLICATION_DUPLICATE')
    if (!job) throw new AppError('NOT_FOUND')
    if (job.status !== 'ACTIVE') throw new AppError('JOB_NOT_OPEN')
    const { candidateId, resumeId } = await readyCandidate(tx, userId)
    const rows = await checkedAnswers(tx, jobOfferId, answers)

    const application = await tx.application
      .create({
        data: { candidateId, jobOfferId, resumeId, coverLetter, answers: { create: rows } },
        select: applicationFields,
      })
      .catch((err: unknown) => {
        // Dos envíos a la vez: el otro se guardó después de contar.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new AppError('APPLICATION_DUPLICATE')
        }
        throw err
      })
    await tx.jobSwipe.upsert({
      where: { candidateId_jobOfferId: { candidateId, jobOfferId } },
      create: { candidateId, jobOfferId, direction: 'RIGHT' },
      update: { direction: 'RIGHT' },
    })
    return toApplication(application)
  })
}

export async function listMine(
  userId: string,
  { status }: ApplicationsQuery,
): Promise<ApplicationForCandidate[]> {
  const applications = await prisma.application.findMany({
    where: { candidate: { userId }, status },
    select: applicationFields,
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
  })
  return applications.map(toApplication)
}

async function ownApplication(
  db: Prisma.TransactionClient,
  userId: string,
  id: string,
): Promise<ApplicationForCandidate> {
  const application = await db.application.findFirst({
    where: { id, candidate: { userId } },
    select: applicationFields,
  })
  if (!application) throw new AppError('NOT_FOUND')
  return toApplication(application)
}

export async function getMine(userId: string, id: string): Promise<ApplicationForCandidate> {
  return ownApplication(prisma, userId, id)
}

export async function withdraw(userId: string, id: string): Promise<ApplicationForCandidate> {
  return prisma.$transaction(async (tx) => {
    // applyTransition no revisa de quién es (C-01).
    await ownApplication(tx, userId, id)
    await applyTransition(tx, id, 'WITHDRAW')
    return ownApplication(tx, userId, id)
  })
}
