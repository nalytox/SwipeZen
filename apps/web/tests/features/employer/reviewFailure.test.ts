import type { ErrorCode } from '@swipzen/shared/common'
import { describe, expect, it } from 'vitest'
import { ApiRequestError } from '../../../src/api/client'
import { reviewFailure } from '../../../src/features/employer/applications/reviewFailure'

const failed = (code: ErrorCode) => new ApiRequestError(409, code, 'mensaje de la API')

describe('decisión que no se guardó', () => {
  it.each([
    ['ALREADY_REVIEWED', 'Ya habías respondido a Teo Marlunar.'],
    ['INVALID_TRANSITION', 'Teo Marlunar retiró su postulación.'],
    ['NOT_FOUND', 'La postulación de Teo Marlunar ya no está disponible.'],
  ] as const)('con %s la postulación ya no espera respuesta', (code, notice) => {
    expect(reviewFailure(failed(code), 'Teo Marlunar')).toEqual({ isSettled: true, notice })
  })

  it.each([failed('INTERNAL'), new TypeError('sin red')])(
    'con cualquier otro error se puede volver a intentar',
    (error) => {
      expect(reviewFailure(error, 'Teo Marlunar')).toEqual({
        isSettled: false,
        notice: 'No sabemos si se guardó tu decisión sobre Teo Marlunar. Inténtalo de nuevo.',
      })
    },
  )
})
