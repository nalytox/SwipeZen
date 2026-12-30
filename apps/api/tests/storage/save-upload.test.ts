import { randomUUID } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { env } from '../../src/config/env'
import { logger } from '../../src/lib/logger'
import { saveUpload, storage } from '../../src/storage'
import { testPrisma } from '../helpers/db'
import { createCandidate, sampleFile } from '../helpers/factories'

const cv = {
  kind: 'CV',
  buffer: sampleFile('pdf', 100),
  mime: 'application/pdf',
  originalName: 'Currículum Ñandú.pdf',
} as const

describe('saveUpload', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('deja la fila con los datos de la subida y el archivo en disco', async () => {
    const { userId } = await createCandidate()
    const file = await saveUpload({ ownerUserId: userId, ...cv })
    expect(file).toMatchObject({
      ownerUserId: userId,
      kind: 'CV',
      mime: 'application/pdf',
      size: 100,
      originalName: 'Currículum Ñandú.pdf',
    })
    expect(await testPrisma.file.findUnique({ where: { id: file.id } })).toEqual(file)
    expect(await readFile(path.join(env.storageDir, file.storageKey))).toEqual(cv.buffer)
  })

  it('guarda el nombre limpio: con un carácter nulo Postgres rechazaría la fila', async () => {
    const { userId } = await createCandidate()
    const file = await saveUpload({
      ownerUserId: userId,
      ...cv,
      originalName: 'CV\u0000\nAna.html',
    })
    expect(file.originalName).toBe('CV Ana.html.pdf')
  })

  it('si la fila no se puede crear, no queda el archivo', async () => {
    const before = await readdir(env.storageDir)
    await expect(saveUpload({ ownerUserId: randomUUID(), ...cv })).rejects.toMatchObject({
      code: 'P2003',
    })
    expect(await readdir(env.storageDir)).toEqual(before)
  })

  it('si tampoco se puede borrar el archivo, responde el error original y queda en el log', async () => {
    const failure = new Error('disco dañado')
    vi.spyOn(storage, 'delete').mockRejectedValue(failure)
    const error = vi.spyOn(logger, 'error')
    await expect(saveUpload({ ownerUserId: randomUUID(), ...cv })).rejects.toMatchObject({
      code: 'P2003',
    })
    expect(error.mock.calls).toEqual([
      [{ err: failure, storageKey: expect.any(String) }, expect.any(String)],
    ])
  })

  it('si la escritura falla a mitad, no queda la fila ni el archivo a medias', async () => {
    const { userId } = await createCandidate()
    const before = await readdir(env.storageDir)
    vi.spyOn(storage, 'put').mockImplementation(async (key) => {
      await writeFile(path.join(env.storageDir, key), '%PDF')
      throw new Error('disco lleno')
    })
    await expect(saveUpload({ ownerUserId: userId, ...cv })).rejects.toThrow('disco lleno')
    expect(await testPrisma.file.count({ where: { ownerUserId: userId } })).toBe(0)
    expect(await readdir(env.storageDir)).toEqual(before)
  })
})
