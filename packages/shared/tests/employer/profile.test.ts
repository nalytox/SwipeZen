import { describe, expect, it } from 'vitest'
import {
  CompanyImageQuerySchema,
  EmployerProfileInputSchema,
  EmployerProfileSchema,
} from '../../src/employer'

function accepts(field: string, value: string) {
  return EmployerProfileInputSchema.safeParse({
    companyName: 'Acme',
    contactEmail: 'personas@acme.example',
    [field]: value,
  }).success
}

function issuePaths(input: unknown) {
  const { error } = EmployerProfileInputSchema.safeParse(input)
  return error?.issues.map(({ path }) => path.join('.')) ?? []
}

describe('EmployerProfileInputSchema', () => {
  it.each([
    ['companyName', 120],
    ['description', 2000],
    ['city', 100],
    ['country', 100],
  ])('%s admite hasta %i caracteres', (field, max) => {
    expect(accepts(field, 'a'.repeat(max))).toBe(true)
    expect(accepts(field, 'a'.repeat(max + 1))).toBe(false)
  })

  it('website admite hasta 300 caracteres', () => {
    const url = 'https://acme.example/'.padEnd(300, 'a')
    expect(accepts('website', url)).toBe(true)
    expect(accepts('website', `${url}a`)).toBe(false)
  })

  it.each(['+56 9 0000 0000', '(72) 200 0000', '+1 (555) 010-0199 000', '90000000'])(
    'acepta el teléfono %s',
    (phone) => {
      expect(accepts('phone', phone)).toBe(true)
    },
  )

  it('acepta un teléfono pegado con marcas invisibles, y lo guarda sin ellas', () => {
    const { data } = EmployerProfileInputSchema.safeParse({
      companyName: 'Acme',
      phone: '\u200E \u202A+56 9 0000 0000\u202C',
    })
    expect(data?.phone).toBe('+56 9 0000 0000')
  })

  it.each([
    '--------',
    '((((((((',
    '9000000',
    '9 000 000 -',
    '+56 9 0000 0000 000000',
    '56+900000000',
  ])('rechaza el teléfono %s', (phone) => {
    expect(accepts('phone', phone)).toBe(false)
  })

  it.each([
    { contactEmail: 'personas@acme.example' },
    { phone: '+56 9 0000 0000' },
    { contactEmail: 'personas@acme.example', phone: '+56 9 0000 0000' },
  ])('basta con un medio de contacto: %o', (contact) => {
    expect(issuePaths({ companyName: 'Acme', ...contact })).toEqual([])
  })

  it('sin correo ni teléfono no se guarda', () => {
    expect(issuePaths({ companyName: 'Acme' })).toEqual(['contactEmail'])
    expect(issuePaths({ companyName: 'Acme', contactEmail: ' ', phone: '' })).toEqual([
      'contactEmail',
    ])
  })

  it('avisa del contacto junto con los demás errores, y una sola vez', () => {
    expect(issuePaths({})).toEqual(['companyName', 'contactEmail'])
    expect(issuePaths({ companyName: 'Acme', contactEmail: 'no-es-un-correo' })).toEqual([
      'contactEmail',
    ])
    expect(issuePaths({ companyName: 'Acme', phone: '123' })).toEqual(['phone'])
  })

  it.each([null, [], 'texto', 3])(
    'un cuerpo que no es un objeto da error y no revienta: %o',
    (body) => {
      expect(EmployerProfileInputSchema.safeParse(body).success).toBe(false)
    },
  )
})

describe('CompanyImageQuerySchema', () => {
  it.each(['WIDE', 'SQUARE'])('acepta la forma %s', (shape) => {
    expect(CompanyImageQuerySchema.parse({ shape })).toEqual({ shape })
  })

  it.each([{}, { shape: 'ROUND' }, { shape: ['WIDE', 'SQUARE'] }])('rechaza %o', (query) => {
    expect(CompanyImageQuerySchema.safeParse(query).success).toBe(false)
  })
})

describe('EmployerProfileSchema', () => {
  it('la empresa ve su imagen con su forma, además de su contacto (D-028)', () => {
    const profile = {
      id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
      companyName: 'Acme',
      description: null,
      city: null,
      country: null,
      website: null,
      logoFileId: null,
      imageFileId: '7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31',
      imageShape: 'WIDE',
      contactEmail: 'personas@acme.example',
      phone: '+56 9 0000 0000',
    }
    expect(EmployerProfileSchema.parse(profile)).toEqual(profile)
  })
})
