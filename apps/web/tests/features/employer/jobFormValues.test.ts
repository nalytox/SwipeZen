import { JobOfferInputSchema } from '@swipzen/shared/employer'
import { describe, expect, it } from 'vitest'
import {
  checkJobForm,
  emptyJobForm,
  formatAmount,
  toJobForm,
  toJobInput,
  type JobForm,
} from '../../../src/features/employer/jobs/jobForm'
import { CONTENT, JOB } from './mountJobForm'

const FORM = toJobForm(JOB)

function inputOf(changes: Partial<JobForm>) {
  return JobOfferInputSchema.parse(toJobInput({ ...FORM, ...changes }))
}

function errorsOf(changes: Partial<JobForm>) {
  const { input, errors } = checkJobForm({ ...FORM, ...changes })
  expect(input === undefined).toBe(Object.keys(errors).length > 0)
  return errors
}

describe('de la oferta al formulario, y de vuelta', () => {
  it.each([
    ['con todo', {}],
    [
      'con solo lo obligatorio',
      {
        educationLevel: null,
        language: null,
        isInclusive: false,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        sectionBenefits: null,
      },
    ],
    ['remota y sin comuna', { modality: 'REMOTE', comunaCode: null, location: 'Chile' }],
    ['remota y con comuna', { modality: 'REMOTE' }],
    ['con otra moneda de la lista', { salaryMin: 900, salaryMax: null, salaryCurrency: 'EUR' }],
    ['con una moneda que no está en la lista', { salaryCurrency: 'ARS' }],
  ] as const)('una oferta %s queda igual', (_case, changes) => {
    const input = toJobInput(toJobForm({ ...JOB, ...changes }))

    expect(JobOfferInputSchema.parse(input)).toEqual({ ...CONTENT, ...changes })
  })

  it('una oferta anterior a D-028 se abre, y lo que le falta queda por elegir', () => {
    const old = {
      ...JOB,
      location: 'Santiago Centro',
      comunaCode: null,
      contractType: 'Plazo fijo, 6 meses',
      workSchedule: null,
      experienceLevel: null,
      educationLevel: null,
      language: null,
      category: 'Datos',
    }
    const form = toJobForm(old)

    expect(form).toMatchObject({
      title: 'Analista de datos',
      comunaCode: '',
      contractType: '',
      workSchedule: '',
      experienceLevel: '',
      category: '',
    })
    expect(Object.keys(checkJobForm(form).errors).sort()).toEqual([
      'category',
      'comunaCode',
      'contractType',
      'experienceLevel',
      'workSchedule',
    ])
  })
})

describe('sueldo', () => {
  it.each([
    ['1200000', 1_200_000],
    ['1.200.000', 1_200_000],
    ['$1.200.000', 1_200_000],
    [' $ 1.200.000 ', 1_200_000],
    ['1 200 000', 1_200_000],
    ['1.200', 1200],
    ['900', 900],
    ['', null],
    ['  ', null],
  ])('%j vale %j', (text, amount) => {
    expect(inputOf({ salaryMin: text, salaryMax: '' })).toMatchObject({ salaryMin: amount })
    expect(inputOf({ salaryMin: '', salaryMax: text })).toMatchObject({ salaryMax: amount })
  })

  it.each([
    '1.200,50',
    '1200,5',
    '1200.5',
    '1.200.00',
    '12.0000',
    '12 00',
    '1,200,000',
    '-1200',
    '$',
    'a convenir',
  ])('%j no es un monto: avisa en vez de adivinar', (text) => {
    const message = 'Escribe un monto entero, sin decimales.'
    expect(errorsOf({ salaryMin: text })).toEqual({ salaryMin: message })
    expect(errorsOf({ salaryMax: text })).toEqual({ salaryMax: message })
  })

  it('cero y un monto que no cabe se explican', () => {
    expect(errorsOf({ salaryMin: '0' })).toEqual({
      salaryMin: 'El sueldo tiene que ser mayor que cero.',
    })
    expect(errorsOf({ salaryMax: '3.000.000.000' })).toEqual({
      salaryMax: 'El sueldo es demasiado alto.',
    })
  })

  it('con uno solo de los dos va la moneda, y sin ninguno no', () => {
    expect(inputOf({ salaryMax: '' })).toMatchObject({
      salaryMin: 1_200_000,
      salaryMax: null,
      salaryCurrency: 'CLP',
    })
    expect(inputOf({ salaryMin: '' })).toMatchObject({
      salaryMin: null,
      salaryMax: 1_500_000,
      salaryCurrency: 'CLP',
    })
    expect(inputOf({ salaryMin: '', salaryMax: '' })).toMatchObject({ salaryCurrency: null })
  })

  it.each([
    ['1200000', '1.200.000'],
    ['1.200.000', '1.200.000'],
    ['$ 1200000', '1.200.000'],
    ['1200', '1.200'],
    ['900', '900'],
    ['', ''],
    ['1.200,50', '1.200,50'],
    ['a convenir', 'a convenir'],
    ['12345678901234567890', '12345678901234567890'],
  ])('formatAmount(%j) es %j', (text, formatted) => {
    expect(formatAmount(text)).toBe(formatted)
  })
})

describe('comuna', () => {
  it('se guarda con su código y su nombre', () => {
    expect(inputOf({ comunaCode: '06105' })).toMatchObject({
      comunaCode: '06105',
      location: 'Doñihue',
    })
  })

  it('solo una oferta remota puede ir sin comuna', () => {
    expect(inputOf({ modality: 'REMOTE', comunaCode: '' })).toMatchObject({
      comunaCode: null,
      location: 'Chile',
    })
    for (const modality of ['ONSITE', 'HYBRID']) {
      expect(errorsOf({ modality, comunaCode: '' })).toEqual({
        comunaCode: 'Elige una comuna de la lista.',
      })
    }
  })
})

describe('lugar guardado', () => {
  const old = { ...JOB, comunaCode: '13125', location: 'Quilicura, Santiago' }

  it.each([
    ['la misma comuna', '13125', 'Quilicura, Santiago'],
    ['otra comuna', '06101', 'Rancagua'],
  ])('con %s queda %j', (_case, comunaCode, location) => {
    expect(toJobInput({ ...toJobForm(old), comunaCode }, old)).toMatchObject({ location })
  })

  it('al dejar sin comuna una oferta remota que tenía, queda Chile', () => {
    const remote = { ...old, modality: 'REMOTE' as const }

    expect(toJobInput({ ...toJobForm(remote), comunaCode: '' }, remote)).toMatchObject({
      location: 'Chile',
    })
  })
})

describe('checkJobForm', () => {
  it('un formulario nuevo parte con la empresa y en pesos, sin pedir estudios ni idioma', () => {
    const complete = {
      ...emptyJobForm('Panadería Tres Hornos'),
      title: 'Panadera o panadero',
      modality: 'ONSITE',
      comunaCode: '06301',
      contractType: 'Indefinido',
      workSchedule: 'Por turnos',
      experienceLevel: 'Sin experiencia',
      category: 'Gastronomía y turismo',
      salaryMin: '650.000',
      summary: 'Harás pan de masa madre.',
      sectionExperience: 'No pedimos.',
      sectionProfile: 'Puntualidad.',
      sectionResponsibilities: 'Amasar y hornear.',
    }

    expect(checkJobForm(complete)).toEqual({
      errors: {},
      input: expect.objectContaining({
        companyName: 'Panadería Tres Hornos',
        salaryCurrency: 'CLP',
        educationLevel: null,
        language: null,
        isInclusive: false,
        sectionBenefits: null,
      }),
    })
  })

  it('con todo vacío dice de una vez todo lo que falta', () => {
    const required = 'Este campo es obligatorio.'

    expect(checkJobForm(emptyJobForm(' '))).toEqual({
      errors: {
        title: required,
        companyName: required,
        modality: 'Elige una modalidad.',
        comunaCode: 'Elige una comuna de la lista.',
        contractType: 'Elige un tipo de contrato.',
        workSchedule: 'Elige una jornada.',
        category: 'Elige una categoría de la lista.',
        experienceLevel: 'Elige la experiencia que pides.',
        summary: required,
        sectionExperience: required,
        sectionProfile: required,
        sectionResponsibilities: required,
      },
    })
  })

  it('un sueldo máximo menor que el mínimo se dice igual, falte o no otra cosa', () => {
    const upsideDown = { salaryMin: '900.000', salaryMax: '800.000' }
    const { salaryMax } = errorsOf(upsideDown)

    expect(salaryMax).toBe('El sueldo máximo no puede ser menor que el mínimo.')
    expect(errorsOf({ ...upsideDown, category: '' })).toMatchObject({ salaryMax })
  })
})
