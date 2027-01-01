import { describe, expect, it } from 'vitest'
import { checkFile } from '../src/common'

const MB = 1024 * 1024

describe('checkFile', () => {
  it.each([
    ['CV', 'application/pdf', 5 * MB, null],
    ['CV', 'application/pdf', 5 * MB + 1, 'FILE_TOO_LARGE'],
    ['CV', 'image/png', 1, 'UNSUPPORTED_FILE_TYPE'],
    ['CV', '', 1, null],
    ['PHOTO', 'image/webp', 3 * MB, null],
    ['PHOTO', 'image/webp', 3 * MB + 1, 'FILE_TOO_LARGE'],
    ['LOGO', 'image/svg+xml', 1, 'UNSUPPORTED_FILE_TYPE'],
    ['COMPANY_IMAGE', 'image/jpeg', 3 * MB, null],
    ['COMPANY_IMAGE', 'application/pdf', 1, 'UNSUPPORTED_FILE_TYPE'],
  ] as const)('%s de tipo «%s» y %i bytes: %s', (kind, type, size, problem) => {
    expect(checkFile(kind, { type, size })).toBe(problem)
  })
})
