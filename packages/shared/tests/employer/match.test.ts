import { describe, expect, it } from 'vitest'
import { CreateMatchSchema, MatchesQuerySchema } from '../../src/employer'

const ID = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

describe('CreateMatchSchema', () => {
  it('pide el id de la postulación', () => {
    expect(CreateMatchSchema.parse({ applicationId: ID })).toEqual({ applicationId: ID })
  })

  it.each([{}, { applicationId: 'abc' }, { applicationId: null }])('rechaza %o', (input) => {
    expect(CreateMatchSchema.safeParse(input).success).toBe(false)
  })
})

describe('MatchesQuerySchema', () => {
  it.each([{}, { cursor: ID }, { jobOfferId: ID }, { cursor: ID, jobOfferId: ID }])(
    'acepta %o',
    (query) => {
      expect(MatchesQuerySchema.parse(query)).toEqual(query)
    },
  )

  it.each([
    { cursor: '' },
    { cursor: 'abc' },
    { cursor: [ID, ID] },
    { jobOfferId: '' },
    { jobOfferId: 'abc' },
  ])('rechaza %o', (query) => {
    expect(MatchesQuerySchema.safeParse(query).success).toBe(false)
  })
})
