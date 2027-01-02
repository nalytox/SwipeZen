import { describe, expect, it } from 'vitest'
import {
  JobOfferForEmployerSchema,
  JobOfferInputSchema,
  JobOfferSummarySchema,
} from '../../src/employer'

const required = {
  title: 'Analista de datos',
  location: 'Rancagua',
  comunaCode: '06101',
  modality: 'HYBRID',
  contractType: 'Indefinido',
  workSchedule: 'Completa',
  experienceLevel: '1 a 3 años',
  category: 'Tecnología y datos',
  summary: 'Vas a ordenar los datos de ventas.',
  sectionExperience: 'Un año con SQL.',
  sectionProfile: 'Explicas lo técnico en simple.',
  sectionResponsibilities: 'Preparar los reportes de cada semana.',
}

function issuesOf(changes: object) {
  const { error } = JobOfferInputSchema.safeParse({ ...required, ...changes })
  return error?.issues.map(({ path, message }) => ({ path: path.join('.'), message })) ?? []
}

describe('JobOfferInputSchema', () => {
  it('acepta solo lo obligatorio y deja lo demás en null', () => {
    expect(JobOfferInputSchema.parse(required)).toEqual({
      ...required,
      companyName: null,
      educationLevel: null,
      language: null,
      isInclusive: false,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      sectionBenefits: null,
    })
  })

  it.each(Object.keys(required))('sin %s no es válida', (field) => {
    expect(issuesOf({ [field]: undefined })).toEqual([{ path: field, message: expect.any(String) }])
  })

  it.each([undefined, ''])('con la modalidad en %j pide elegir una', (modality) => {
    expect(issuesOf({ modality })).toEqual([{ path: 'modality', message: 'Elige una modalidad.' }])
  })

  it.each([undefined, '', 'Tecnología', 'tecnología y datos'])(
    'con la categoría en %j pide elegir una de la lista (D-025)',
    (category) => {
      expect(issuesOf({ category })).toEqual([
        { path: 'category', message: 'Elige una categoría de la lista.' },
      ])
    },
  )

  it.each([
    ['contractType', 'Elige un tipo de contrato.'],
    ['workSchedule', 'Elige una jornada.'],
    ['experienceLevel', 'Elige la experiencia que pides.'],
  ])('%s es obligatorio y se elige de su lista (D-028)', (field, message) => {
    for (const value of [undefined, '', 'Lo que se acuerde']) {
      expect(issuesOf({ [field]: value })).toEqual([{ path: field, message }])
    }
  })

  it.each([
    ['educationLevel', 'Técnicos', 'Elige los estudios de la lista.'],
    ['language', 'Inglés', 'Elige un idioma de la lista.'],
  ])('%s es opcional, pero se elige de su lista (D-028)', (field, value, message) => {
    expect(JobOfferInputSchema.parse({ ...required, [field]: value })).toMatchObject({
      [field]: value,
    })
    expect(JobOfferInputSchema.parse({ ...required, [field]: '' })).toMatchObject({ [field]: null })
    expect(issuesOf({ [field]: 'Lo que se acuerde' })).toEqual([{ path: field, message }])
  })

  it('isInclusive solo admite un booleano', () => {
    expect(JobOfferInputSchema.parse({ ...required, isInclusive: true }).isInclusive).toBe(true)
    expect(issuesOf({ isInclusive: 'Sí' })).toEqual([
      { path: 'isInclusive', message: expect.any(String) },
    ])
  })

  it.each(['ONSITE', 'HYBRID'])(
    'una oferta %s sin comuna pregunta dónde se trabaja',
    (modality) => {
      for (const comunaCode of [undefined, null, '']) {
        expect(issuesOf({ modality, comunaCode })).toEqual([
          { path: 'comunaCode', message: 'Elige la comuna donde se trabaja.' },
        ])
      }
    },
  )

  it('una oferta remota va sin comuna, y si trae una se guarda', () => {
    const remote = { ...required, modality: 'REMOTE' }
    expect(JobOfferInputSchema.parse({ ...remote, comunaCode: undefined }).comunaCode).toBeNull()
    expect(JobOfferInputSchema.parse(remote).comunaCode).toBe('06101')
  })

  it.each(['99999', 'Rancagua', '6101'])('la comuna %j no está en la lista', (comunaCode) => {
    for (const modality of ['ONSITE', 'HYBRID', 'REMOTE']) {
      expect(issuesOf({ modality, comunaCode })).toEqual([
        { path: 'comunaCode', message: 'Elige una comuna de la lista.' },
      ])
    }
  })

  it.each([
    ['title', 120],
    ['companyName', 120],
    ['location', 120],
    ['summary', 300],
    ['sectionExperience', 3000],
    ['sectionProfile', 3000],
    ['sectionResponsibilities', 3000],
    ['sectionBenefits', 3000],
  ])('%s admite hasta %i caracteres', (field, max) => {
    expect(issuesOf({ [field]: 'a'.repeat(max) })).toEqual([])
    expect(issuesOf({ [field]: 'a'.repeat(max + 1) })).toEqual([
      { path: field, message: `Usa hasta ${max} caracteres.` },
    ])
  })

  it.each([
    ['el mínimo menor que el máximo', { salaryMin: 900_000, salaryMax: 1_200_000 }],
    ['el mínimo igual al máximo', { salaryMin: 900_000, salaryMax: 900_000 }],
    ['solo el mínimo', { salaryMin: 900_000 }],
    ['solo el máximo', { salaryMax: 900_000 }],
  ])('acepta un sueldo en CLP con %s', (_case, salary) => {
    expect(issuesOf({ ...salary, salaryCurrency: 'CLP' })).toEqual([])
  })

  it.each([
    ['decimales', 900_000.5, 'Escribe un monto entero, sin decimales.'],
    ['un cero', 0, 'El sueldo tiene que ser mayor que cero.'],
    ['un monto que no cabe en INTEGER', 3_000_000_000, 'El sueldo es demasiado alto.'],
  ])('rechaza un sueldo con %s', (_case, salary, message) => {
    expect(issuesOf({ salaryMin: salary, salaryCurrency: 'CLP' })).toEqual([
      { path: 'salaryMin', message },
    ])
    expect(issuesOf({ salaryMax: salary, salaryCurrency: 'CLP' })).toEqual([
      { path: 'salaryMax', message },
    ])
  })

  it('rechaza un mínimo mayor que el máximo', () => {
    const salary = { salaryMin: 1_200_000, salaryMax: 900_000, salaryCurrency: 'CLP' }
    expect(issuesOf(salary)).toEqual([
      { path: 'salaryMax', message: 'El sueldo máximo no puede ser menor que el mínimo.' },
    ])
  })

  it.each([
    ['el mínimo', { salaryMin: 900_000 }],
    ['el máximo', { salaryMax: 900_000 }],
  ])('con solo %s pide la moneda', (_case, salary) => {
    expect(issuesOf(salary)).toEqual([
      { path: 'salaryCurrency', message: 'Indica la moneda del sueldo.' },
    ])
  })

  it('la moneda es un código de tres letras y queda en mayúsculas', () => {
    const salary = { salaryMin: 900_000 }
    expect(
      JobOfferInputSchema.parse({ ...required, ...salary, salaryCurrency: ' clp ' }).salaryCurrency,
    ).toBe('CLP')
    expect(issuesOf({ ...salary, salaryCurrency: 'pesos' })).toEqual([
      { path: 'salaryCurrency', message: 'Usa el código de tres letras, por ejemplo CLP.' },
    ])
  })
})

describe('JobOfferForEmployerSchema', () => {
  it('trae la comuna y nada de la empresa, también en una oferta anterior a D-028', () => {
    const job = {
      ...required,
      id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
      companyName: 'Acme',
      imageFileId: null,
      educationLevel: 'Técnicos',
      language: 'Inglés',
      isInclusive: true,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      sectionBenefits: null,
      status: 'DRAFT',
      publishedAt: null,
      questions: [
        {
          id: '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
          text: '¿Sabes SQL?',
          position: 1,
          isRequired: true,
        },
      ],
      areQuestionsLocked: false,
    }
    expect(JobOfferForEmployerSchema.parse(job)).toEqual(job)
    const old = {
      ...job,
      comunaCode: null,
      contractType: 'Plazo fijo, 6 meses',
      workSchedule: null,
      experienceLevel: null,
      educationLevel: null,
      language: null,
      isInclusive: false,
    }
    expect(JobOfferForEmployerSchema.parse(old)).toEqual(old)
  })
})

describe('JobOfferSummarySchema', () => {
  const counts = { PENDING: 2, ACCEPTED: 1, REJECTED: 0, WITHDRAWN: 0, MATCH: 1 }
  const summary = {
    id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
    title: 'Analista de datos',
    status: 'ACTIVE',
    counts,
  }

  it('trae la oferta con el conteo de cada estado', () => {
    expect(JobOfferSummarySchema.parse(summary)).toEqual(summary)
  })

  it('exige los cinco estados, también los que están en cero', () => {
    const incomplete = { PENDING: 2, ACCEPTED: 1, REJECTED: 0, WITHDRAWN: 0 }
    expect(JobOfferSummarySchema.safeParse({ ...summary, counts: incomplete }).success).toBe(false)
  })
})
