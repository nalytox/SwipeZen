import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CandidateProfileInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
} from '../../src/candidate'

const NAME = { firstName: 'Ana', lastName: 'Ejemplo' }
const JOB = { company: 'Acme', position: 'Analista', startDate: '2022-03-01' }
const STUDY = { institution: 'Instituto', degree: 'Técnica', startDate: '2018-03-01' }

function issues(result: { error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join('.'))
}

describe('CandidateProfileInputSchema', () => {
  it('con solo el nombre, deja lo demás en null y las habilidades vacías', () => {
    expect(CandidateProfileInputSchema.parse({ ...NAME, phone: '', city: '  ' })).toEqual({
      ...NAME,
      phone: null,
      city: null,
      region: null,
      country: null,
      comunaCode: null,
      profession: null,
      areaOfInterest: null,
      skills: [],
      bio: null,
    })
  })

  it.each([
    ['firstName', 80],
    ['lastName', 80],
    ['city', 100],
    ['region', 100],
    ['country', 100],
    ['profession', 120],
    ['bio', 2000],
  ])('%s admite hasta %i caracteres', (field, max) => {
    const accepts = (length: number) =>
      CandidateProfileInputSchema.safeParse({ ...NAME, [field]: 'a'.repeat(length) }).success
    expect(accepts(max)).toBe(true)
    expect(accepts(max + 1)).toBe(false)
  })

  it('la comuna sale de la lista oficial', () => {
    const comuna = (comunaCode: string) =>
      CandidateProfileInputSchema.safeParse({ ...NAME, comunaCode })
    expect(comuna('06101').data?.comunaCode).toBe('06101')
    expect(comuna('').data?.comunaCode).toBeNull()
    expect(issues(comuna('99999'))).toEqual(['comunaCode'])
  })

  it('el área de interés sale de la lista de categorías', () => {
    const area = (areaOfInterest: string) =>
      CandidateProfileInputSchema.safeParse({ ...NAME, areaOfInterest })
    expect(area('Salud').data?.areaOfInterest).toBe('Salud')
    expect(area('').data?.areaOfInterest).toBeNull()
    expect(area('salud').success).toBe(false)
  })

  it('usa la misma regla de teléfono que la empresa', () => {
    const phone = (value: string) =>
      CandidateProfileInputSchema.safeParse({ ...NAME, phone: value }).success
    expect(phone('+56 9 0000 0000')).toBe(true)
    expect(phone('--------')).toBe(false)
  })

  it('recorta las habilidades y quita las repetidas sin mirar mayúsculas', () => {
    const { skills } = CandidateProfileInputSchema.parse({
      ...NAME,
      skills: [' Vue ', 'vue', 'Excel'],
    })
    expect(skills).toEqual(['Vue', 'Excel'])
  })

  it.each([
    ['vacía', ['']],
    ['de 41 caracteres', ['a'.repeat(41)]],
    ['con coma', ['C, C++']],
    ['con un emoji partido', ['a\ud83d']],
    ['número 21', Array.from({ length: 21 }, (_, i) => `h${i}`)],
  ])('rechaza una habilidad %s', (_case, skills) => {
    expect(CandidateProfileInputSchema.safeParse({ ...NAME, skills }).success).toBe(false)
  })
})

describe.each([
  ['ExperienceInputSchema', ExperienceInputSchema, JOB],
  ['EducationInputSchema', EducationInputSchema, STUDY],
])('%s', (_name, schema, input) => {
  it('sin fecha de término queda en null', () => {
    expect(schema.parse({ ...input, endDate: '' })).toMatchObject({ ...input, endDate: null })
  })

  it('puede terminar el mismo día, pero no antes de empezar', () => {
    expect(schema.safeParse({ ...input, endDate: input.startDate }).success).toBe(true)
    expect(issues(schema.safeParse({ ...input, endDate: '2017-01-01' }))).toEqual(['endDate'])
  })

  it.each(['', '2022-02-30', '01-03-2022', '0000-01-01', '1899-12-31'])(
    'rechaza %j como inicio',
    (startDate) => {
      expect(issues(schema.safeParse({ ...input, startDate }))).toEqual(['startDate'])
    },
  )

  describe('con un año lejano', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it.each(['startDate', 'endDate'])('acepta hasta diez años más en %s', (field) => {
      vi.useFakeTimers({ now: new Date('2026-06-15T12:00:00Z') })
      const parse = (date: string) => schema.safeParse({ ...input, [field]: date })

      expect(parse('2036-12-31').success).toBe(true)
      for (const date of ['2037-01-01', '2202-03-01']) {
        expect(parse(date).error?.issues).toMatchObject([
          { path: [field], message: 'Revisa el año.' },
        ])
      }

      // The limit moves with the date, also in a server that has been running for months.
      vi.setSystemTime(new Date('2027-06-15T12:00:00Z'))
      expect(parse('2037-01-01').success).toBe(true)
    })
  })
})
