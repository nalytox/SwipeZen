import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import type { ApplicationForEmployer } from '@swipzen/shared/common'
import { loginAs } from '../../support/auth'
import { button, expectStatus, NEW_JOB, requiredJob, writeJob, type JobText } from './jobForm'
import { offerCard, PANEL } from './jobsPanel'

const API_URL = 'http://localhost:3000/api/v1'

export const REVIEW_REQUEST = '**/api/v1/employer/applications/*/review'

export const heading = (page: Page) => page.getByRole('heading', { level: 1 })
export const card = (page: Page) => page.locator('[data-swipe-card]')
// Only in the card: the detail has headings of this level too, and it is still there for a moment.
export const onCard = (page: Page) => card(page).getByRole('heading', { level: 2 })
export const noMore = (page: Page) =>
  page.getByRole('heading', { name: 'No quedan postulantes por revisar' })

// From the panel of the company.
export async function openDeck(page: Page, title: string) {
  await offerCard(page, title)
    .getByRole('link', { name: `Revisar postulantes de ${title}` })
    .click()
  // The deck also ignores clicks for a moment when its first card shows up.
  await expect(page.getByRole('button', { name: 'Aceptar', exact: true })).toBeVisible()
  await pauseBetweenClicks(page)
}

// The screen of one person. Only the phone links to it from the card: on a desktop the detail is
// already next to it.
export async function openDetail(page: Page, name: string, applicationId: string) {
  if (page.viewportSize()!.width < 1024) {
    await page.getByRole('link', { name: `Ver detalle de ${name}` }).click()
  } else {
    await page.goto(`/empresa/postulaciones/${applicationId}`)
  }
  await expect(heading(page)).toHaveText(name)
  // Like the deck, the detail ignores clicks for a moment when the person shows up.
  await pauseBetweenClicks(page)
}

// As the company of the page. Gives the id of the offer.
export async function publishJob(page: Page, job: JobText) {
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  return new URL(page.url()).pathname.split('/').at(-2)!
}

// As the candidate of the page, to an offer without questions.
export async function applyTo(page: Page, jobId: string, coverLetter?: string) {
  await page.goto(`/candidato/ofertas/${jobId}/postular`)
  await expect(heading(page)).toHaveText('Sin preguntas')
  for (const next of [
    'Revisa tus respuestas',
    'Carta de interés',
    'Resumen',
    'Confirma tu postulación',
  ]) {
    await button(page, 'Siguiente').click()
    await expect(heading(page)).toHaveText(next)
    if (next === 'Carta de interés' && coverLetter) {
      await page.getByLabel(/Cuenta por qué te interesa/).fill(coverLetter)
    }
  }
  await button(page, 'Confirmar postulación').click()
  await expect(heading(page)).toHaveText('Postulación enviada')
}

interface Person {
  firstName: string
  lastName: string
  phone?: string
}

interface Applicant {
  name: string
  email: string
  applicationId: string
  // Its own session, so it can act while the page is signed in as the company.
  headers: { Authorization: string }
}

// As the candidate of the page. Renames the person, because own.signUp() always gives the same name.
async function applyByApi(page: Page, jobId: string, person: Person) {
  const session = await (await page.request.post(`${API_URL}/auth/refresh`)).json()
  const headers = { Authorization: `Bearer ${session.accessToken}` }
  const profile = await (await page.request.get(`${API_URL}/candidates/me`, { headers })).json()
  const renamed = await page.request.put(`${API_URL}/candidates/me`, {
    headers,
    data: { ...profile, ...person },
  })
  expect(renamed.status()).toBe(200)
  const applied = await page.request.post(`${API_URL}/applications`, {
    headers,
    data: { jobOfferId: jobId, answers: [] },
  })
  expect(applied.status()).toBe(201)
  const applicant: Applicant = {
    name: `${person.firstName} ${person.lastName}`,
    email: session.user.email,
    applicationId: (await applied.json()).id,
    headers,
  }
  return applicant
}

export async function statusOf(page: Page, { headers, applicationId }: Applicant) {
  const answered = await page.request.get(`${API_URL}/applications/mine`, { headers })
  const mine: { id: string; status: string }[] = await answered.json()
  return mine.find(({ id }) => id === applicationId)?.status
}

export async function withdrawByApi(page: Page, { headers, applicationId }: Applicant) {
  const answered = await page.request.post(`${API_URL}/applications/${applicationId}/withdraw`, {
    headers,
  })
  expect(answered.status()).toBe(200)
}

// A new offer with these people waiting, in the order given. Leaves the page on the panel of its
// company. Needs the fixtures of the test, which afterwards delete all but the account of the company.
export async function offerWithApplicants(
  page: Page,
  company: { signUp: () => Promise<string> },
  own: { signUp: (options: { isReady: boolean }) => Promise<void> },
  people: Person[],
) {
  const job = requiredJob()
  const companyEmail = await company.signUp()
  const jobId = await publishJob(page, job)
  const applicants: Applicant[] = []
  for (const person of people) {
    await own.signUp({ isReady: true })
    applicants.push(await applyByApi(page, jobId, person))
  }
  await page.context().clearCookies()
  await loginAs(page, companyEmail)
  await expect(page).toHaveURL(PANEL)
  return {
    jobId,
    title: job['Título *'] as string,
    companyName: job['Empresa *'] as string,
    companyEmail,
    applicants,
  }
}

// The deck ignores a click that comes less than half a second after a decision, so a double click
// does not decide on the next person. Nothing on screen tells when that time is over.
export async function pauseBetweenClicks(page: Page) {
  await page.waitForTimeout(600)
}

// A made-up application, for the answers that are simulated.
export function mockApplication(
  firstName: string,
  overrides: Partial<ApplicationForEmployer> = {},
  lastName = 'Prueba',
): ApplicationForEmployer {
  return {
    id: randomUUID(),
    status: 'PENDING',
    submittedAt: '2026-12-18T15:00:00.000Z',
    decidedAt: null,
    coverLetter: 'Hola.',
    resumeFileId: randomUUID(),
    answers: [],
    jobOffer: {
      id: '00000000-0000-4000-8000-000000000101',
      title: 'Desarrolladora o desarrollador full stack',
    },
    candidate: {
      id: randomUUID(),
      firstName,
      lastName,
      city: 'Ciudad Arcilla',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Desarrolladora frontend',
      areaOfInterest: null,
      skills: ['TypeScript', 'Accesibilidad'],
      bio: 'Desarrollo interfaces claras y accesibles.',
      photoFileId: null,
      experiences: [],
      educations: [],
    },
    ...overrides,
  }
}

// So that deciding spends nothing: for tests that only want to see what comes after.
export async function simulateReview(page: Page) {
  await page.route(REVIEW_REQUEST, (route) =>
    route.fulfill({ json: mockApplication('Simulada', { status: 'ACCEPTED' }) }),
  )
}
