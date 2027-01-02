import { InstantSchema } from '@swipzen/shared/candidate'
import { z } from 'zod'
import { AppError } from './errors'

const CursorSchema = z.tuple([InstantSchema, z.uuid()])

// Guarda los valores y no solo el id: al pedir la página siguiente, esa fila puede no existir o ya
// no calzar con el filtro.
export function encodeCursor(date: string, id: string): string {
  return Buffer.from(JSON.stringify([date, id])).toString('base64url')
}

export function decodeCursor(cursor: string): [date: string, id: string] {
  try {
    const json: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    return CursorSchema.parse(json)
  } catch {
    throw new AppError('VALIDATION_ERROR', {
      details: [{ path: 'cursor', message: 'El cursor no es válido.' }],
    })
  }
}
