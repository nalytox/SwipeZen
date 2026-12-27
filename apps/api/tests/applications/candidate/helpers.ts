import { ApplicationForCandidateSchema, JobOfferCardSchema } from '@swipzen/shared/common'
import request from 'supertest'
import type { Prisma } from '../../../src/generated/prisma/client'
import type { AuthHeaders } from '../../candidates/helpers'
import { createJobs, type JobChanges } from '../../feed/helpers'
import { testApp } from '../../helpers/app'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import { createResume } from '../../helpers/factories'

export const app = testApp()
export const APPLICATIONS = '/api/v1/applications'

// Estricto: un campo de más en la respuesta hace fallar el parse.
export const StrictApplicationSchema = ApplicationForCandidateSchema.extend({
  jobOffer: JobOfferCardSchema.strict(),
}).strict()

const COMPLETE_PROFILE = {
  phone: '+56 9 1234 5678',
  city: 'Rancagua',
  country: 'Chile',
  profession: 'Analista',
}

export function apply(headers: AuthHeaders, input: object) {
  return request(app).post(APPLICATIONS).set(headers).send(input)
}

export async function createQuestion(
  jobOfferId: string,
  position: number,
  { isRequired = true }: { isRequired?: boolean } = {},
) {
  return testPrisma.jobQuestion.create({
    data: { jobOfferId, position, text: `¿Pregunta ${position}?`, isRequired },
  })
}

// Un candidato que puede postular y una oferta con una pregunta obligatoria y una opcional.
export async function setup({
  job: jobChanges = {},
  profile = {},
}: { job?: JobChanges; profile?: Prisma.CandidateProfileUpdateInput } = {}) {
  const { headers, profileId } = await loginAs('CANDIDATE')
  await testPrisma.candidateProfile.update({
    where: { id: profileId },
    data: { ...COMPLETE_PROFILE, ...profile },
  })
  const resume = await createResume(profileId, { isCurrent: true })
  const [job] = await createJobs([jobChanges])
  const jobOfferId = job!.id
  const required = await createQuestion(jobOfferId, 1)
  const optional = await createQuestion(jobOfferId, 2, { isRequired: false })
  const input = {
    jobOfferId,
    answers: [
      { questionId: required.id, answer: true },
      { questionId: optional.id, answer: false },
    ],
    coverLetter: 'Me interesa el equipo.',
  }
  return { headers, profileId, resume, job: job!, jobOfferId, required, optional, input }
}

// Todo lo que una postulación deja en la base para esa oferta.
export async function stored(jobOfferId: string) {
  const [applications, answers, swipes] = await Promise.all([
    testPrisma.application.findMany({ where: { jobOfferId } }),
    testPrisma.applicationAnswer.findMany({
      where: { application: { jobOfferId } },
      select: { questionId: true, questionText: true, answer: true },
      orderBy: { questionText: 'asc' },
    }),
    testPrisma.jobSwipe.findMany({
      where: { jobOfferId },
      select: { candidateId: true, direction: true },
    }),
  ])
  return { applications, answers, swipes }
}

export const NOTHING = { applications: [], answers: [], swipes: [] }
