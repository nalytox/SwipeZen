import request from 'supertest'
import type { ApplicationStatus, JobOffer } from '../../src/generated/prisma/client'
import type { AuthHeaders } from '../candidates/helpers'
import { testApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { testPrisma } from '../helpers/db'
import { createApplication, createFile, createJobOffer, createResume } from '../helpers/factories'

export const app = testApp()
export const MATCHES = '/api/v1/matches'

export const COMPANY_CONTACT = { email: 'personas@nubecanela.test', phone: '+56 72 222 3333' }
export const CANDIDATE_PHONE = '+56 9 8765 4321'

export function confirm(headers: AuthHeaders, body: object) {
  return request(app).post(MATCHES).set(headers).send(body)
}

export function listMatches(headers: AuthHeaders, query: object = {}) {
  return request(app).get(MATCHES).query(query).set(headers)
}

export function getMatch(headers: AuthHeaders, id: string) {
  return request(app).get(`${MATCHES}/${id}`).set(headers)
}

async function emailOf(userId: string) {
  const { email } = await testPrisma.user.findUniqueOrThrow({ where: { id: userId } })
  return email
}

export async function createCompany() {
  const login = await loginAs('EMPLOYER')
  const logo = await createFile(login.userId, 'LOGO')
  await testPrisma.employerProfile.update({
    where: { id: login.profileId },
    data: {
      companyName: 'Nube Canela',
      logoFileId: logo.id,
      contactEmail: COMPANY_CONTACT.email,
      phone: COMPANY_CONTACT.phone,
    },
  })
  return { ...login, logoFileId: logo.id, accountEmail: await emailOf(login.userId) }
}

export async function createPerson() {
  const login = await loginAs('CANDIDATE')
  const photo = await createFile(login.userId, 'PHOTO')
  await testPrisma.candidateProfile.update({
    where: { id: login.profileId },
    data: { firstName: 'Rosa', lastName: 'Fuentes', phone: CANDIDATE_PHONE, photoFileId: photo.id },
  })
  const resume = await createResume(login.profileId, { isCurrent: true })
  return {
    ...login,
    photoFileId: photo.id,
    resumeId: resume.id,
    accountEmail: await emailOf(login.userId),
  }
}

type Company = Awaited<ReturnType<typeof createCompany>>
type Person = Awaited<ReturnType<typeof createPerson>>

export async function applicationFor(
  person: Person,
  company: Company,
  status: ApplicationStatus = 'ACCEPTED',
  offer?: JobOffer,
) {
  const job = offer ?? (await createJobOffer(company.profileId))
  const application = await createApplication({
    candidateId: person.profileId,
    jobOfferId: job.id,
    resumeId: person.resumeId,
    status,
  })
  return { application, job }
}

export async function scenario(status: ApplicationStatus = 'ACCEPTED') {
  const [company, person] = await Promise.all([createCompany(), createPerson()])
  return { company, person, ...(await applicationFor(person, company, status)) }
}

// Inserta el Match sin pasar por la API, para fijar su id y su fecha.
export async function createMatch(
  person: Person,
  company: Company,
  data: { id?: string; createdAt?: Date } = {},
  offer?: JobOffer,
) {
  const { application, job } = await applicationFor(person, company, 'MATCH', offer)
  const match = await testPrisma.match.create({
    data: {
      ...data,
      applicationId: application.id,
      candidateId: person.profileId,
      employerId: company.profileId,
      jobOfferId: job.id,
    },
  })
  return { match, job }
}
