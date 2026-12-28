import type { ApplicationStatus } from '../../../src/generated/prisma/client'
import { testApp } from '../../helpers/app'
import { loginAs } from '../../helpers/auth'
import { testPrisma } from '../../helpers/db'
import { createApplication, createResume } from '../../helpers/factories'

export const app = testApp()

// Una postulación de un candidato nuevo, con su CV.
export async function applicant(
  jobOfferId: string,
  {
    id,
    status = 'PENDING',
    submittedAt,
  }: { id?: string; status?: ApplicationStatus; submittedAt?: Date } = {},
) {
  const { headers, profileId, userId } = await loginAs('CANDIDATE')
  const resume = await createResume(profileId, { isCurrent: true })
  const application = await createApplication({
    candidateId: profileId,
    jobOfferId,
    resumeId: resume.id,
    status,
  })
  const stored = await testPrisma.application.update({
    where: { id: application.id },
    data: { id, submittedAt },
  })
  return { ...stored, candidateHeaders: headers, profileId, userId, resume }
}
