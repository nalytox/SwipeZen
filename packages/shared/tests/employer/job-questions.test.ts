import { describe, expect, it } from 'vitest'
import { JobQuestionsInputSchema } from '../../src/employer'

const ok = (questions: unknown) => JobQuestionsInputSchema.safeParse({ questions })
const paths = (questions: unknown) => ok(questions).error?.issues.map(({ path }) => path.join('.'))

describe('JobQuestionsInputSchema', () => {
  it('una pregunta es obligatoria si no se dice lo contrario, y su texto va sin espacios de más', () => {
    expect(ok([{ text: ' ¿Sabes SQL? ' }, { text: '¿Viajas?', isRequired: false }]).data).toEqual({
      questions: [
        { text: '¿Sabes SQL?', isRequired: true },
        { text: '¿Viajas?', isRequired: false },
      ],
    })
  })

  it('acepta ninguna, y hasta 10 de 200 caracteres', () => {
    expect(ok([]).success).toBe(true)
    expect(ok(Array.from({ length: 10 }, () => ({ text: 'a'.repeat(200) }))).success).toBe(true)
  })

  it.each([
    ['once preguntas', Array.from({ length: 11 }, () => ({ text: '¿Sí?' })), ['questions']],
    ['un texto vacío', [{ text: '¿Sí?' }, { text: '  ' }], ['questions.1.text']],
    ['201 caracteres', [{ text: 'a'.repeat(201) }], ['questions.0.text']],
    ['el carácter nulo', [{ text: 'a\0b' }], ['questions.0.text']],
    ['algo que no es una lista', 'hola', ['questions']],
  ])('rechaza %s', (_case, questions, expected) => {
    expect(paths(questions)).toEqual(expected)
  })
})
