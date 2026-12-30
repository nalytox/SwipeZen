import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { expect, test as base, type Page } from '@playwright/test'
import type {
  ContractType,
  EducationLevel,
  ExperienceLevel,
  ImageShape,
  JobCategory,
  Language,
  Modality,
  WorkSchedule,
} from '@swipzen/shared/common'
import { Client } from 'pg'
import { SEED_PASSWORD } from '../../support/auth'

const API_URL = 'http://localhost:3000/api/v1'
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1']

// Marks every account made here. Swipes and profiles hang from one of them.
const EMAIL_PREFIX = 'e2e-explorar-'
const LOCK_KEY = 20_230_001
const LOCK_WAIT_MS = 5 * 60_000

// No other offer pays this much in dollars, so with these filters only the ones made here show up.
export const OWN_SALARY = 90_000
export const OWN_FILTERS = `sueldo=${OWN_SALARY}&moneda=USD`
export const OWN_DECK = `/candidato?${OWN_FILTERS}`

// Only the offers made here carry this name, and that is how they are found to delete them.
export const COMPANY = {
  name: 'Taller Tres Quillayes',
  description: 'Restauramos muebles y enseñamos el oficio.',
  city: 'Curicó',
  country: 'Chile',
  contactEmail: 'taller@example.com',
  phone: '+56 75 200 0000',
}

export interface OfferInput {
  title: string
  modality?: Modality
  category?: JobCategory
  salaryMin?: number | null
  salaryMax?: number | null
  salaryCurrency?: string
  benefits?: string
  questions?: string[]
  comunaCode?: string
  contractType?: ContractType
  workSchedule?: WorkSchedule
  experienceLevel?: ExperienceLevel
  educationLevel?: EducationLevel
  language?: Language
  isInclusive?: boolean
}

export interface CreatedOffer {
  id: string
  title: string
}

export function sectionsOf(title: string) {
  return {
    summary: `Resumen de ${title}.`,
    responsibilities: `Tareas de ${title}.`,
    experience: `Experiencia para ${title}.`,
    profile: `Perfil para ${title}.`,
  }
}

function localClient(): Client {
  if (!process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(fileURLToPath(new URL('../../../../../.env', import.meta.url)))
    } catch {
      // Without the file, the check below explains what is missing.
    }
  }
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is missing: the E2E offers need a database')
  const client = new Client({ connectionString })
  // Read from the client and not from the URL, where "?host=" would replace the one in sight.
  if (!LOCAL_HOSTS.includes(client.host)) {
    throw new Error(`The E2E offers only go into a local database (received: "${client.host}")`)
  }
  return client
}

// Nothing with an application or a file can be deleted before them.
async function removeOwnData(client: Client) {
  const emails = [`${EMAIL_PREFIX}%@example.com`]
  const ownUsers = 'SELECT id FROM users WHERE email LIKE $1'
  const ownCandidates = `SELECT id FROM candidate_profiles WHERE user_id IN (${ownUsers})`
  await client.query(`DELETE FROM matches WHERE candidate_id IN (${ownCandidates})`, emails)
  await client.query(`DELETE FROM applications WHERE candidate_id IN (${ownCandidates})`, emails)
  await client.query('DELETE FROM job_offers WHERE company_name = $1', [COMPANY.name])
  await client.query(`DELETE FROM resumes WHERE candidate_id IN (${ownCandidates})`, emails)
  await client.query(`DELETE FROM files WHERE owner_user_id IN (${ownUsers})`, emails)
  await client.query('DELETE FROM users WHERE email LIKE $1', emails)
}

// An image has only one company and there is no screen to upload it yet, so these offers hang from the
// company of the seed that already has it.
async function seedCompanyWith(client: Client, shape: ImageShape): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    'SELECT id FROM employer_profiles WHERE image_shape = $1 LIMIT 1',
    [shape],
  )
  if (!rows[0]) throw new Error('The seed has no company image: run npm run db:seed')
  return rows[0].id
}

async function createCompany(client: Client): Promise<string> {
  const userId = randomUUID()
  const employerId = randomUUID()
  // Nobody signs in as this company, so its password does not have to be a real hash.
  await client.query(
    `INSERT INTO users (id, email, password_hash, role, updated_at)
     VALUES ($1, $2, 'none', 'EMPLOYER', now())`,
    [userId, `${EMAIL_PREFIX}${userId}@example.com`],
  )
  await client.query(
    `INSERT INTO employer_profiles
       (id, user_id, company_name, description, city, country, contact_email, phone, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
    [
      employerId,
      userId,
      COMPANY.name,
      COMPANY.description,
      COMPANY.city,
      COMPANY.country,
      COMPANY.contactEmail,
      COMPANY.phone,
    ],
  )
  return employerId
}

async function insertOffer(
  client: Client,
  employerId: string,
  offer: OfferInput,
  publishedAt: Date,
): Promise<CreatedOffer> {
  const id = randomUUID()
  const { summary, responsibilities, experience, profile } = sectionsOf(offer.title)
  await client.query(
    `INSERT INTO job_offers
       (id, employer_id, title, company_name, location, modality, contract_type, category,
        salary_min, salary_max, salary_currency, summary, section_responsibilities,
        section_experience, section_profile, section_benefits, published_at, comuna_code,
        work_schedule, experience_level, education_level, language, is_inclusive, status,
        updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
        $20, $21, $22, $23, 'ACTIVE', now())`,
    [
      id,
      employerId,
      offer.title,
      COMPANY.name,
      COMPANY.city,
      offer.modality ?? 'HYBRID',
      offer.contractType ?? 'Indefinido',
      offer.category ?? 'Otra',
      offer.salaryMin ?? null,
      offer.salaryMax === undefined ? OWN_SALARY + 5_000 : offer.salaryMax,
      offer.salaryCurrency ?? 'USD',
      summary,
      responsibilities,
      experience,
      profile,
      offer.benefits ?? null,
      // As text, because the column has no zone and pg would write a Date in local time.
      publishedAt.toISOString(),
      offer.comunaCode ?? null,
      offer.workSchedule ?? null,
      offer.experienceLevel ?? null,
      offer.educationLevel ?? null,
      offer.language ?? null,
      offer.isInclusive ?? false,
    ],
  )
  for (const [index, text] of (offer.questions ?? []).entries()) {
    await client.query(
      `INSERT INTO job_questions (id, job_offer_id, text, position, updated_at)
       VALUES ($1, $2, $3, $4, now())`,
      [randomUUID(), id, text, index + 1],
    )
  }
  return { id, title: offer.title }
}

async function createOffers(
  client: Client,
  offers: OfferInput[],
  image?: ImageShape,
): Promise<CreatedOffer[]> {
  const employerId = image ? await seedCompanyWith(client, image) : await createCompany(client)
  const now = Date.now()
  const created: CreatedOffer[] = []
  for (const [index, offer] of offers.entries()) {
    created.push(await insertOffer(client, employerId, offer, new Date(now - index * 1000)))
  }
  return created
}

interface SignUpOptions {
  withProfile?: boolean
  comunaCode?: string
  // Where they work today.
  company?: string
  // With all it takes to apply (C-08).
  isReady?: boolean
}

export const RESUME_NAME = 'cv-rocio.pdf'
export const RESUME_FILE = {
  name: RESUME_NAME,
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
}
const CONTACT = {
  phone: '+56 9 0000 0000',
  city: 'Curicó',
  country: 'Chile',
  profession: 'Tapicera',
}

async function signUp(
  page: Page,
  { withProfile = true, comunaCode, company, isReady = false }: SignUpOptions = {},
) {
  // Shares its cookies with the page, so the next page.goto() is already signed in.
  const registered = await page.request.post(`${API_URL}/auth/register`, {
    data: {
      email: `${EMAIL_PREFIX}${randomUUID()}@example.com`,
      password: SEED_PASSWORD,
      role: 'CANDIDATE',
    },
  })
  expect(registered.status()).toBe(201)
  if (!withProfile) return
  const { accessToken } = await registered.json()
  const headers = { Authorization: `Bearer ${accessToken}` }
  const saved = await page.request.put(`${API_URL}/candidates/me`, {
    headers,
    data: { firstName: 'Rocío', lastName: 'Paredes', comunaCode, ...(isReady ? CONTACT : {}) },
  })
  expect(saved.ok()).toBe(true)
  if (isReady) {
    const uploaded = await page.request.post(`${API_URL}/candidates/me/resume`, {
      headers,
      multipart: { file: RESUME_FILE },
    })
    expect(uploaded.status()).toBe(201)
  }
  if (!company) return
  const added = await page.request.post(`${API_URL}/candidates/me/experiences`, {
    headers,
    data: { company, position: 'Vendedora', startDate: '2024-03-01' },
  })
  expect(added.ok()).toBe(true)
}

interface SavedApplication {
  status: string
  coverLetter: string | null
  resume: string
  answers: { text: string; answer: boolean }[]
}

async function applicationsTo(client: Client, { id }: CreatedOffer): Promise<SavedApplication[]> {
  const { rows } = await client.query<SavedApplication>(
    `SELECT a.status, a.cover_letter AS "coverLetter", f.original_name AS resume,
       (SELECT coalesce(json_agg(json_build_object('text', w.question_text, 'answer', w.answer)
                                 ORDER BY q.position), '[]')
        FROM application_answers w JOIN job_questions q ON q.id = w.question_id
        WHERE w.application_id = a.id) AS answers
     FROM applications a
     JOIN resumes r ON r.id = a.resume_id
     JOIN files f ON f.id = r.file_id
     WHERE a.job_offer_id = $1`,
    [id],
  )
  return rows
}

interface OwnData {
  // In the order given: the first one is the newest, and so the one on top.
  createOffers: (offers: OfferInput[], image?: ImageShape) => Promise<CreatedOffer[]>
  signUp: (options?: SignUpOptions) => Promise<void>
  pause: (offer: CreatedOffer) => Promise<void>
  applicationsTo: (offer: CreatedOffer) => Promise<SavedApplication[]>
  // As the company would, until its screens exist.
  decide: (offer: CreatedOffer, status: 'ACCEPTED' | 'REJECTED') => Promise<void>
}

export const test = base.extend<{ own: OwnData }>({
  // Every candidate sees every active offer, so only one test at a time can have its own. The lock
  // goes with the connection: if the process dies, it is free again and the next test cleans up.
  own: [
    async ({ page }, use) => {
      const client = localClient()
      await client.connect()
      try {
        await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY])
        await removeOwnData(client)
        await use({
          createOffers: (offers, image) => createOffers(client, offers, image),
          signUp: (options) => signUp(page, options),
          pause: async ({ id }) => {
            await client.query("UPDATE job_offers SET status = 'PAUSED' WHERE id = $1", [id])
          },
          applicationsTo: (offer) => applicationsTo(client, offer),
          decide: async ({ id }, status) => {
            await client.query(
              'UPDATE applications SET status = $2, decided_at = now() WHERE job_offer_id = $1',
              [id, status],
            )
          },
        })
        await removeOwnData(client)
      } finally {
        await client.end()
      }
    },
    { timeout: LOCK_WAIT_MS },
  ],
})
