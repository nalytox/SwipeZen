import { describe, expect, it } from 'vitest'
import {
  checkQuestions,
  haveChanged,
  toDrafts,
} from '../../../src/features/employer/jobs/jobQuestions'

const SAVED = [
  { id: 'a', text: '¿Vives en San Fernando?', position: 1, isRequired: true },
  { id: 'b', text: '¿Tienes licencia?', position: 2, isRequired: false },
]

describe('borradores de las preguntas', () => {
  it('toDrafts copia texto y obligatoriedad, con una key única en cada uno', () => {
    const drafts = [...toDrafts(SAVED), ...toDrafts(SAVED)]

    expect(drafts.slice(0, 2)).toMatchObject([
      { text: '¿Vives en San Fernando?', isRequired: true },
      { text: '¿Tienes licencia?', isRequired: false },
    ])
    expect(new Set(drafts.map((draft) => draft.key)).size).toBe(4)
  })

  it('haveChanged no cuenta lo recién leído ni los espacios en las puntas', () => {
    const [first, second] = toDrafts(SAVED)

    expect(haveChanged([first!, second!], SAVED)).toBe(false)
    expect(haveChanged([{ ...first!, text: `  ${first!.text} ` }, second!], SAVED)).toBe(false)
    expect(haveChanged([], [])).toBe(false)
  })

  it('haveChanged cuenta el texto, la obligatoriedad, el orden y la cantidad', () => {
    const [first, second] = toDrafts(SAVED)

    expect(haveChanged([{ ...first!, text: 'Otra' }, second!], SAVED)).toBe(true)
    expect(haveChanged([{ ...first!, isRequired: false }, second!], SAVED)).toBe(true)
    expect(haveChanged([second!, first!], SAVED)).toBe(true)
    expect(haveChanged([first!], SAVED)).toBe(true)
    expect(haveChanged([first!, second!], [])).toBe(true)
  })

  it('checkQuestions entrega lo que pide la API, sin espacios en las puntas', () => {
    const drafts = toDrafts(SAVED)
    drafts[0]!.text = '  ¿Vives cerca? '

    expect(checkQuestions(drafts).input).toEqual({
      questions: [
        { text: '¿Vives cerca?', isRequired: true },
        { text: '¿Tienes licencia?', isRequired: false },
      ],
    })
  })

  it('checkQuestions pone el error en su borrador y lo quita cuando se corrige', () => {
    const drafts = toDrafts(SAVED)
    drafts[1]!.text = '   '

    const bad = checkQuestions(drafts)
    expect(bad.input).toBeUndefined()
    expect(bad.drafts.map((draft) => draft.error)).toEqual([
      undefined,
      'Este campo es obligatorio.',
    ])
    expect(bad.drafts.map((draft) => draft.key)).toEqual(drafts.map((draft) => draft.key))

    bad.drafts[1]!.text = 'a'.repeat(201)
    expect(checkQuestions(bad.drafts).drafts[1]!.error).toBe('Usa hasta 200 caracteres.')

    bad.drafts[1]!.text = 'a'.repeat(200)
    expect(checkQuestions(bad.drafts).drafts[1]!.error).toBeUndefined()
  })
})
