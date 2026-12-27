import { describe, expect, it } from 'vitest'
import { ApplicationInputSchema } from '../../src/candidate'

const OFFER = '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69'
const QUESTION = '63bddfc0-fa9b-4770-803d-b0dee8a55ad3'

function parse(input: object) {
  return ApplicationInputSchema.safeParse({ jobOfferId: OFFER, answers: [], ...input })
}

describe('ApplicationInputSchema', () => {
  it('sin carta, o con una en blanco, queda en null', () => {
    expect(parse({}).data?.coverLetter).toBeNull()
    expect(parse({ coverLetter: '  \n ' }).data?.coverLetter).toBeNull()
  })

  it('admite una carta de 2000 caracteres y no de 2001', () => {
    expect(parse({ coverLetter: 'a'.repeat(2000) }).success).toBe(true)
    expect(parse({ coverLetter: 'a'.repeat(2001) }).success).toBe(false)
  })

  it('rechaza dos respuestas a la misma pregunta', () => {
    const answers = [true, false].map((answer) => ({ questionId: QUESTION, answer }))
    expect(parse({ answers }).success).toBe(false)
  })

  it('una respuesta es Sí o No', () => {
    expect(parse({ answers: [{ questionId: QUESTION, answer: true }] }).success).toBe(true)
    expect(parse({ answers: [{ questionId: QUESTION, answer: 'Sí' }] }).success).toBe(false)
  })

  it('exige las respuestas, aunque sea una lista vacía', () => {
    expect(parse({ answers: undefined }).success).toBe(false)
  })
})
