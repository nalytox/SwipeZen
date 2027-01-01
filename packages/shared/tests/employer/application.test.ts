import { describe, expect, it } from 'vitest'
import { ApplicantsQuerySchema } from '../../src/employer'

describe('ApplicantsQuerySchema', () => {
  it.each([{}, { status: 'PENDING' }, { cursor: 'abc' }, { status: 'MATCH', cursor: 'abc' }])(
    'acepta %o',
    (query) => {
      expect(ApplicantsQuerySchema.parse(query)).toEqual(query)
    },
  )

  it.each([{ status: '' }, { status: 'pending' }, { status: ['PENDING', 'MATCH'] }])(
    'rechaza %o',
    (query) => {
      expect(ApplicantsQuerySchema.safeParse(query).success).toBe(false)
    },
  )
})
