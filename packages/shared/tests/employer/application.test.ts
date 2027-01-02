import { describe, expect, it } from 'vitest'
import { ApplicantsQuerySchema, ReviewInputSchema } from '../../src/employer'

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

describe('ReviewInputSchema', () => {
  it.each(['ACCEPT', 'REJECT'])('acepta %s', (decision) => {
    expect(ReviewInputSchema.parse({ decision })).toEqual({ decision })
  })

  it.each([{}, { decision: 'ACCEPTED' }, { decision: null }])('rechaza %o', (input) => {
    expect(ReviewInputSchema.safeParse(input).success).toBe(false)
  })
})
