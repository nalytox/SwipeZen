import { writeFileSync } from 'node:fs'
import { expect, test, type AndroidDevice, type Page } from '@playwright/test'
import { logout, menu, SEED_CANDIDATE, SEED_PASSWORD, submitLogin } from '../support/auth'
import { adb, connect, currentActivity, killApp, openApp, pressBack, tapNative } from './phone'

const RESUME_NAME = 'cv-emulador.pdf'

// Each test goes on from where the previous one left the phone.
test.describe.configure({ mode: 'serial' })

let device: AndroidDevice
let page: Page
const refreshTokens = new Set<string>()
let interesting: string

function watchRefreshTokens(of: Page) {
  of.on('response', async (response) => {
    if (!/\/auth\/(login|refresh)$/.test(response.url()) || !response.ok()) return
    const body = (await response.json().catch(() => null)) as { refreshToken?: string } | null
    if (body?.refreshToken) refreshTokens.add(body.refreshToken)
  })
}

async function openAndWatch() {
  page = await openApp(device)
  watchRefreshTokens(page)
}

function topCard() {
  return page.getByRole('group', { name: 'Ofertas: tarjeta actual' })
}

// Waits for the API, because the next step can close the app.
async function decide(name: 'Me interesa' | 'Descartar'): Promise<string> {
  const title = (await topCard().getByRole('heading').textContent())!.trim()
  const saved = page.waitForResponse((response) => /\/swipe$/.test(response.url()))
  await page.getByRole('button', { name, exact: true }).click()
  expect((await saved).status()).toBe(204)
  await expect(topCard().getByRole('heading', { name: title })).toHaveCount(0)
  return title
}

function goTo(name: string) {
  return menu(page, 'Candidato').getByRole('link', { name }).click()
}

test.beforeAll(async () => {
  writeFileSync(test.info().outputPath(RESUME_NAME), '%PDF-1.4\n%%EOF\n')
  adb('push', test.info().outputPath(RESUME_NAME), `/sdcard/Download/${RESUME_NAME}`)
  // The picker lists what the system has indexed.
  adb(
    ...['shell', 'content', 'call', '--uri', 'content://media'],
    ...['--method', 'scan_volume', '--arg', 'external_primary'],
  )
  // The emulator has a hardware keyboard, which hides the one on screen.
  adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1')
  // The default size loses the first lines before the last test reads them.
  adb('logcat', '-G', '16M')
  adb('logcat', '-c')
  device = await connect()
  await openAndWatch()
})

test.afterEach(async () => {
  const info = test.info()
  if (info.status === info.expectedStatus) return
  // Of the whole phone: the failure can be in a window of the system.
  writeFileSync(info.outputPath('pantalla.png'), await device.screenshot())
  writeFileSync(info.outputPath('actividad.txt'), currentActivity())
  writeFileSync(info.outputPath('logcat.txt'), adb('logcat', '-d'))
})

test.afterAll(async () => {
  await device?.close()
})

test('ingresa', async () => {
  await submitLogin(page, SEED_CANDIDATE, SEED_PASSWORD)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await expect(topCard()).toBeVisible()
  await expect.poll(() => refreshTokens.size).toBeGreaterThan(0)
})

test('explora y decide', async () => {
  const discarded = await decide('Descartar')
  interesting = await decide('Me interesa')

  await goTo('Por completar')
  await expect(page.getByRole('heading', { name: interesting })).toBeVisible()
  await expect(page.getByRole('heading', { name: discarded })).toHaveCount(0)
})

test('elige su CV con el selector del sistema y lo comparte', async () => {
  await goTo('Perfil')
  await page.locator('label', { hasText: /Subir (CV|otra versión)/ }).click()
  await tapNative(RESUME_NAME, (node) => node.includes(`text="${RESUME_NAME}"`))
  await expect(page.getByText('Guardamos tu CV.')).toBeVisible()

  const download = page.getByRole('button', { name: `Descargar ${RESUME_NAME}` }).first()
  await expect(download).toHaveAccessibleDescription(/^Vigente/)
  await download.click()
  await expect.poll(currentActivity).toContain('ChooserActivity')
  pressBack()
  await expect.poll(currentActivity).toContain('MainActivity')
  // Closing the menu without choosing is not an error.
  await expect(download).toHaveAccessibleDescription(/^Vigente/)
  await expect(page.getByText('No pudimos descargar tu CV.')).toHaveCount(0)
})

test('el botón Atrás cierra la ventana, vuelve y al final sale', async () => {
  await page.getByRole('button', { name: /^Agregar experiencia/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  pressBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/\/candidato\/perfil$/)

  pressBack()
  await expect(page).toHaveURL(/\/candidato\/por-completar$/)
  pressBack()
  await expect(page).toHaveURL(/\/candidato$/)
  pressBack()
  await expect.poll(currentActivity).not.toContain('cl.swipezen.app')
})

test('la sesión sobrevive a cerrar y abrir la app', async () => {
  await killApp()
  await openAndWatch()

  await expect(menu(page, 'Candidato')).toBeVisible()
  await goTo('Por completar')
  await expect(page.getByRole('heading', { name: interesting })).toBeVisible()
})

test('el refresh token no queda al alcance de la página ni en el registro del sistema', async () => {
  expect(refreshTokens.size).toBeGreaterThan(0)
  const reachable = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
  )
  const log = adb('logcat', '-d')
  // Without printing it: the report of the run can be read by anyone with access to the repo.
  const leaks = [...refreshTokens].filter(
    (token) => reachable.includes(token) || log.includes(token),
  )
  expect(leaks.length).toBe(0)
})

test('cerrar sesión sigue cerrada al abrir la app', async () => {
  await logout(page, 'Candidato')
  await expect(page).toHaveURL(/\/ingresar$/)

  await killApp()
  await openAndWatch()
  await expect(page.getByLabel('Correo')).toBeVisible()
  await expect(menu(page, 'Candidato')).toHaveCount(0)
})

test('el teclado no tapa el campo donde se escribe', async () => {
  const height = await page.evaluate(() => window.innerHeight)
  // With a real finger, or the system does not open the keyboard.
  await tapNative('La contraseña', (node) => node.includes('password="true"'))
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBeLessThan(height - 100)

  await expect(page.getByLabel('Contraseña')).toBeFocused()
  await expect(page.getByLabel('Contraseña')).toBeInViewport({ ratio: 1 })
})
