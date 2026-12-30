import { describe, expect, it } from 'vitest'
import { decodeCursor, encodeCursor } from '../../src/lib/cursor'

const DATE = '2026-12-20T15:30:00.123Z'
const ID = '7f2c1a90-3b4d-4e5f-8a6b-1c2d3e4f5a6b'
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

describe('cursor por fecha e id', () => {
  it('lo que se guarda es lo que se lee, y cabe en una URL', () => {
    const cursor = encodeCursor(DATE, ID)
    expect(encodeURIComponent(cursor)).toBe(cursor)
    expect(decodeCursor(cursor)).toEqual([DATE, ID])
  })

  it.each([
    ['vacío', ''],
    ['que no es JSON', 'hola'],
    ['sin id', encode([DATE])],
    ['con una fecha inválida', encode(['ayer', ID])],
    ['con un id que no es UUID', encode([DATE, '1'])],
    ['con algo de más', encode([DATE, ID, 'x'])],
  ])('uno %s da error de validación', (_case, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'cursor', message: 'El cursor no es válido.' }],
      }),
    )
  })
})
