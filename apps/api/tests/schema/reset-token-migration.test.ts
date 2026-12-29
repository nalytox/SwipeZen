import { readFileSync } from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createCandidate } from '../helpers/factories'
import { testDatabaseUrl } from '../helpers/test-database'

const migration = readFileSync(
  path.resolve(
    import.meta.dirname,
    '../../prisma/migrations/20261229120000_unique_reset_token_hash/migration.sql',
  ),
  'utf8',
)
const client = new pg.Client({ connectionString: testDatabaseUrl() })

beforeAll(async () => {
  await client.connect()
})

afterAll(async () => {
  await client.end()
})

it('con tokens repetidos no falla: queda uno por token, y el vigente si lo hay', async () => {
  const { userId } = await createCandidate()
  // Todo se deshace al final: los índices vuelven a su lugar aunque algo falle.
  await client.query('BEGIN')
  try {
    // Con otra zona horaria, comparar con now() a secas tomaría por vencido uno vigente.
    await client.query(`SET LOCAL TIME ZONE 'Pacific/Auckland'`)
    await client.query(
      'DROP INDEX password_reset_tokens_token_hash_key, refresh_tokens_expires_at_idx',
    )
    await client.query(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at, updated_at)
       SELECT gen_random_uuid(), $1, hash, utc + ttl, CASE WHEN used THEN utc END, utc + age, utc
       FROM (SELECT now() AT TIME ZONE 'UTC' AS utc) AS clock, (VALUES
         ('mixto', interval '30 minutes', false, interval '-30 minutes'),
         ('mixto', interval '40 minutes', true, interval '-20 minutes'),
         ('mixto', interval '-1 minute', false, interval '-1 minute'),
         ('vencido', interval '-1 day', false, interval '-2 days'),
         ('vencido', interval '-1 day', false, interval '-3 days'),
         ('unico-vencido', interval '-1 day', false, interval '-2 days'),
         ('unico-vigente', interval '1 hour', false, interval '0')
       ) AS row (hash, ttl, used, age)`,
      [userId],
    )
    await client.query(migration)
    const { rows } = await client.query(
      `SELECT token_hash, used_at IS NULL AND expires_at > now() AT TIME ZONE 'UTC' AS valid
       FROM password_reset_tokens WHERE user_id = $1 ORDER BY token_hash`,
      [userId],
    )
    expect(rows).toEqual([
      { token_hash: 'mixto', valid: true },
      { token_hash: 'unico-vencido', valid: false },
      { token_hash: 'unico-vigente', valid: true },
      { token_hash: 'vencido', valid: false },
    ])
  } finally {
    await client.query('ROLLBACK')
  }
})
