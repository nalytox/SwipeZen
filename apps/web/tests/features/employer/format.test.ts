import type { ApplicationStatus, JobStatus } from '@swipzen/shared/common'
import { describe, expect, it } from 'vitest'
import {
  describeJob,
  describeStatus,
  formatName,
  telHref,
} from '../../../src/features/employer/format'

const NONE = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 }

const phraseOf = (status: JobStatus, counts: Partial<Record<ApplicationStatus, number>> = {}) =>
  describeJob({ status, counts: { ...NONE, ...counts } })

describe('describeJob', () => {
  it.each([
    ['ACTIVE', { ACCEPTED: 1, MATCH: 1 }, 'Activa. 1 aceptada, 1 Match.'],
    ['PAUSED', { WITHDRAWN: 1, MATCH: 1 }, 'Pausada. 1 retirada, 1 Match.'],
    ['CLOSED', { REJECTED: 1 }, 'Cerrada. 1 rechazada.'],
    [
      'CLOSED',
      { ACCEPTED: 2, REJECTED: 3, WITHDRAWN: 4, MATCH: 5 },
      'Cerrada. 2 aceptadas, 3 rechazadas, 4 retiradas, 5 Matches.',
    ],
  ] as const)('%s con %o se lee "%s"', (status, counts, phrase) => {
    expect(phraseOf(status, counts)).toBe(phrase)
  })

  it('las que faltan por revisar no van en la frase: tienen su propio número', () => {
    expect(phraseOf('ACTIVE', { PENDING: 3 })).toBe('Activa.')
  })

  it.each([
    ['DRAFT', 'Borrador, sin publicar.'],
    ['ACTIVE', 'Activa, sin postulaciones.'],
    ['PAUSED', 'Pausada, sin postulaciones.'],
    ['CLOSED', 'Cerrada, sin postulaciones.'],
  ] as const)('%s sin postulaciones lo dice', (status, phrase) => {
    expect(phraseOf(status)).toBe(phrase)
  })
})

describe('describeStatus', () => {
  it.each([
    ['DRAFT', 'Borrador, sin publicar.'],
    ['ACTIVE', 'Activa.'],
    ['PAUSED', 'Pausada.'],
    ['CLOSED', 'Cerrada.'],
  ] as const)('%s se lee "%s"', (status, phrase) => {
    expect(describeStatus(status)).toBe(phrase)
  })
})

describe('formatName', () => {
  it('junta el nombre y el apellido', () => {
    expect(formatName({ firstName: 'Teo', lastName: 'Marlunar' })).toBe('Teo Marlunar')
  })
})

describe('telHref', () => {
  it.each([
    ['+56 9 1234 5678', 'tel:+56912345678'],
    ['(02) 2345-6789', 'tel:0223456789'],
    ['+44 (0)20 7946 0000', 'tel:+442079460000'],
    ['  +56\u00a0(9) 1234-5678 ', 'tel:+56912345678'],
  ])('de %s arma %s', (phone, href) => {
    expect(telHref(phone)).toBe(href)
  })
})
