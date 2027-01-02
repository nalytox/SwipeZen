import pg from 'pg'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { loginAs } from '../helpers/auth'
import { resetDb, testPrisma } from '../helpers/db'
import { createJobOffer } from '../helpers/factories'
import { getFeed } from './helpers'

const OFFERS = 2000
const SWIPED = 1000

beforeAll(resetDb)
afterAll(async () => {
  vi.restoreAllMocks()
  await resetDb()
})

// Mira el plan y no el tiempo, que cambia con la máquina.
it('el feed de quien ya deslizó mucho no compara cada oferta con cada swipe', async () => {
  const { profileId: employerId } = await loginAs('EMPLOYER')
  const { profileId, headers } = await loginAs('CANDIDATE')
  const { id: base } = await createJobOffer(employerId)
  await testPrisma.$executeRaw`
    INSERT INTO job_offers (id, employer_id, title, company_name, location, modality, contract_type,
      category, summary, section_experience, section_profile, section_responsibilities, status,
      published_at, updated_at)
    SELECT gen_random_uuid(), employer_id, title, company_name, location, modality, contract_type,
      category, repeat('x', 300), repeat('x', 500), repeat('x', 500), repeat('x', 500), status,
      published_at - n * interval '1 minute', updated_at
    FROM job_offers, generate_series(1, ${OFFERS}::int) n WHERE id = ${base}::uuid`
  // Con 300 personas de 10 swipes, Postgres cree que cualquiera tiene pocos.
  await testPrisma.$executeRaw`
    WITH people AS (
      INSERT INTO users (id, email, password_hash, role, updated_at)
      SELECT gen_random_uuid(), 'p' || n || '@test.local', 'hash', 'CANDIDATE', now()
      FROM generate_series(1, 300) n RETURNING id)
    INSERT INTO candidate_profiles (id, user_id, first_name, last_name, updated_at)
    SELECT gen_random_uuid(), id, 'Ana', 'Pérez', now() FROM people`
  await testPrisma.$executeRaw`
    WITH offers AS (SELECT id, row_number() OVER (ORDER BY published_at DESC) AS n FROM job_offers),
      people AS (SELECT id, row_number() OVER () AS n FROM candidate_profiles)
    INSERT INTO job_swipes (id, candidate_id, job_offer_id, direction, updated_at)
    SELECT gen_random_uuid(), people.id, offers.id, 'LEFT', now() FROM people JOIN offers
      ON CASE WHEN people.id = ${profileId}::uuid THEN offers.n <= ${SWIPED}::int
         ELSE (offers.n + people.n) % 200 = 0 END`
  await testPrisma.$executeRaw`ANALYZE`

  const query = vi.spyOn(pg.Client.prototype, 'query')
  const res = await getFeed(headers)
  expect(res.status).toBe(200)
  expect(res.body.items).toHaveLength(10)

  const calls: unknown[][] = query.mock.calls
  const sent = calls.map(([config]) => config as pg.QueryConfig)
  const feed = sent.find(({ text }) => text.includes('job_swipes'))!
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  const { rows } = await client.query(`EXPLAIN ANALYZE ${feed.text}`, feed.values)
  await client.end()
  const plan = rows.map((row) => row['QUERY PLAN'] as string).join('\n')
  const compared = Number(/Rows Removed by Join Filter: (\d+)/.exec(plan)?.[1] ?? 0)
  expect(compared, plan).toBeLessThan(10 * OFFERS)
})
