import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deferred } from '../deferred'

vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}))

// What the phone keeps when the app closes.
let disk: string | null

// The module reads the phone once, so every test opens the app again.
async function openApp() {
  vi.resetModules()
  return import('../../src/native/refreshToken')
}

beforeEach(() => {
  vi.resetAllMocks()
  disk = null
  vi.mocked(SecureStorage.getItem).mockImplementation(async () => disk)
  vi.mocked(SecureStorage.setItem).mockImplementation(async (_key, value) => void (disk = value))
  vi.mocked(SecureStorage.removeItem).mockImplementation(async () => void (disk = null))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('refresh token en el teléfono', () => {
  it('sigue ahí al cerrar y abrir la app', async () => {
    await (await openApp()).setRefreshToken('uno')
    expect(await (await openApp()).getRefreshToken()).toBe('uno')
  })

  it('al borrarlo no queda en el teléfono', async () => {
    const tokens = await openApp()
    await tokens.setRefreshToken('uno')
    await tokens.setRefreshToken(null)
    expect(await tokens.getRefreshToken()).toBeNull()
    expect(disk).toBeNull()
  })

  it('replace no pisa el de una sesión que empezó o terminó después', async () => {
    const tokens = await openApp()
    await tokens.setRefreshToken('uno')
    await tokens.replaceRefreshToken('uno', 'dos')
    expect(disk).toBe('dos')

    await tokens.replaceRefreshToken('uno', 'tarde')
    expect(disk).toBe('dos')

    await tokens.setRefreshToken(null)
    await tokens.replaceRefreshToken('dos', 'tarde')
    expect(disk).toBeNull()
  })

  it('con escrituras lentas queda lo último', async () => {
    const tokens = await openApp()
    const slow = deferred<void>()
    vi.mocked(SecureStorage.setItem).mockImplementationOnce(async (_key, value) => {
      await slow.promise
      disk = value
    })
    const first = tokens.setRefreshToken('uno')
    const last = tokens.setRefreshToken(null)
    slow.resolve()
    await Promise.all([first, last])
    expect(disk).toBeNull()
  })

  it('una lectura lenta no pisa el ingreso que terminó antes', async () => {
    const tokens = await openApp()
    const slow = deferred<string | null>()
    vi.mocked(SecureStorage.getItem).mockReturnValueOnce(slow.promise)
    const reading = tokens.getRefreshToken()
    await tokens.setRefreshToken('nuevo')
    slow.resolve('viejo')
    expect(await reading).toBe('nuevo')
  })

  it('un fallo al leerlo no se recuerda como si no hubiera sesión', async () => {
    disk = 'uno'
    vi.mocked(SecureStorage.getItem).mockRejectedValueOnce(new Error('osError'))
    const tokens = await openApp()
    await expect(tokens.getRefreshToken()).rejects.toThrow('osError')
    expect(await tokens.getRefreshToken()).toBe('uno')
  })

  it('si no puede guardarlo, la sesión sirve hasta cerrar la app', async () => {
    const tokens = await openApp()
    await tokens.setRefreshToken('uno')
    vi.mocked(SecureStorage.setItem).mockRejectedValue(new Error('osError'))
    await tokens.setRefreshToken('dos')
    expect(await tokens.getRefreshToken()).toBe('dos')
    // Never the old one, which the API would take as stolen and close the session (D-024).
    expect(disk).toBeNull()
  })

  it('si el teléfono no contesta al leer, lo dice y la próxima vez prueba de nuevo', async () => {
    vi.useFakeTimers()
    disk = 'uno'
    vi.mocked(SecureStorage.getItem).mockReturnValueOnce(new Promise(() => {}))
    const tokens = await openApp()
    const reading = expect(tokens.getRefreshToken()).rejects.toThrow('timeout')
    await vi.advanceTimersByTimeAsync(5_000)
    await reading
    expect(await tokens.getRefreshToken()).toBe('uno')
  })

  it('si no contesta al guardar deja seguir, y una escritura tardía no revive un token viejo', async () => {
    vi.useFakeTimers()
    const tokens = await openApp()
    const slow = deferred<void>()
    vi.mocked(SecureStorage.setItem).mockImplementationOnce(async (_key, value) => {
      await slow.promise
      disk = value
    })
    const signingIn = tokens.setRefreshToken('uno')
    await vi.advanceTimersByTimeAsync(5_000)
    await signingIn
    expect(await tokens.getRefreshToken()).toBe('uno')

    const signingOut = tokens.setRefreshToken(null)
    slow.resolve()
    await signingOut
    expect(disk).toBeNull()
  })
})
