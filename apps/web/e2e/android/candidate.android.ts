import { writeFileSync } from 'node:fs'
import { expect, test, type AndroidDevice, type Page } from '@playwright/test'
import { logout, menu, SEED_CANDIDATE, SEED_PASSWORD, submitLogin } from '../support/auth'
import {
  adb,
  connect,
  currentActivity,
  killApp,
  openApp,
  pressBack,
  tapNative,
  inputState,
} from './phone'
import { printReport, watchPage } from './report'

const RESUME_NAME = 'cv-emulador.pdf'
const PHOTO_NAME = 'foto-emulador.png'
const LETTER = 'Me gusta la oferta'

// Each test goes on from where the previous one left the phone.
test.describe.configure({ mode: 'serial' })

let device: AndroidDevice
let page: Page
let interesting: string

async function openAndWatch() {
  page = await openApp(device)
  watchPage(page)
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

const title = () => page.getByRole('heading', { level: 1 })

// With a real finger, or the system does not open the keyboard.
async function openKeyboard(description: string, matches: (node: string) => boolean) {
  const height = await windowHeight()
  await tapNative(description, matches)
  await expect.poll(windowHeight).toBeLessThan(height - 100)
  return height
}

function windowHeight() {
  return page.evaluate(() => window.innerHeight)
}

function goTo(name: string) {
  return menu(page, 'Candidato').getByRole('link', { name }).click()
}

test.beforeAll(async () => {
  writeFileSync(test.info().outputPath(RESUME_NAME), '%PDF-1.4\n%%EOF\n')
  adb('push', test.info().outputPath(RESUME_NAME), `/sdcard/Download/${RESUME_NAME}`)
  // Any picture will do.
  adb('shell', 'screencap', '-p', `/sdcard/Download/${PHOTO_NAME}`)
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
  // At the end, because a page that does not answer makes it wait.
  await printReport(page, info.title)
})

test.afterAll(async () => {
  await device?.close()
})

test('TEMPORAL: Atrás tras ingresar, varias veces', async () => {
  test.setTimeout(600_000)
  for (let round = 1; round <= 10; round++) {
    await killApp()
    adb('shell', 'pm', 'clear', 'cl.swipezen.app')
    await openAndWatch()
    await submitLogin(page, SEED_CANDIDATE, SEED_PASSWORD)
    await expect(topCard()).toBeVisible({ timeout: 60_000 })
    await page.evaluate(() => {
      document.addEventListener('backbutton', () => (document.title += '|atras'))
    })
    const afterLogin = inputState()
    await page.getByRole('link', { name: 'Filtros' }).click()
    await expect(page).toHaveURL(/filtros=1/)
    const before = inputState()
    pressBack()
    await page.waitForTimeout(3_000)
    const after = inputState()
    const [url, heard] = await page.evaluate(() => [location.search, document.title])
    console.log(
      `RONDA ${round}: url=${url || 'cerrado'} título=${heard}\n[ingreso] ${afterLogin}\n[antes] ${before}\n[después] ${after}`,
    )
  }
  await killApp()
  adb('shell', 'pm', 'clear', 'cl.swipezen.app')
  await openAndWatch()
})

test('ingresa', async () => {
  await submitLogin(page, SEED_CANDIDATE, SEED_PASSWORD)
  // The emulator has just started and everything is slow.
  await expect(menu(page, 'Candidato')).toBeVisible({ timeout: 60_000 })
  await expect(topCard()).toBeVisible()
})

test('Atrás cierra los filtros y la app sigue abierta', async () => {
  await page.getByRole('link', { name: 'Filtros' }).click()
  await expect(page).toHaveURL(/filtros=1/)
  pressBack()
  await expect(page).toHaveURL(/\/candidato$/)
  await expect(topCard()).toBeVisible()
  expect(currentActivity()).toContain('MainActivity')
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

test('postula: preguntas, carta con el teclado abierto y envío', async () => {
  await page.getByRole('button', { name: `Postular a ${interesting}` }).click()
  await expect(title()).toHaveText(/pregunta/)
  for (const yes of await page.getByRole('main').getByText('Sí', { exact: true }).all()) {
    await yes.click()
  }
  const next = page.getByRole('button', { name: 'Siguiente' })
  await next.click()
  await expect(title()).toHaveText('Revisa tus respuestas')
  await next.click()
  await expect(title()).toHaveText('Carta de interés')

  const letter = page.getByLabel(/Cuenta por qué te interesa/)
  const height = await openKeyboard('La carta', (node) => node.includes('android.widget.EditText'))
  await expect(letter).toBeFocused()
  await expect(letter).toBeInViewport({ ratio: 1 })
  adb('shell', 'input', 'text', LETTER.replaceAll(' ', '%s'))
  await expect(letter).toHaveValue(LETTER)
  // The first one only hides the keyboard.
  pressBack()
  await expect.poll(windowHeight).toBe(height)
  await expect(title()).toHaveText('Carta de interés')

  await next.click()
  await expect(title()).toHaveText('Resumen')
  await expect(page.getByRole('main')).toContainText(LETTER)
  await next.click()
  await page.getByRole('button', { name: 'Confirmar postulación' }).click()
  await expect(title()).toHaveText('Postulación enviada')

  await goTo('Postulaciones')
  await expect(page.getByRole('main')).toContainText(interesting)
})

test('el refresh token no queda al alcance de la página ni en el registro del sistema', async () => {
  // Loading the page again asks for one with the listener on, so this is the one in use.
  const answer = page.waitForResponse((response) => /\/auth\/refresh$/.test(response.url()))
  await page.reload()
  const { refreshToken } = (await (await answer).json()) as { refreshToken?: string }
  // Without printing it: anyone with access to the repo can read the report of the run.
  expect(typeof refreshToken).toBe('string')
  await expect(menu(page, 'Candidato')).toBeVisible()

  const reachable = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
  )
  expect(reachable.includes(refreshToken!)).toBe(false)
  expect(adb('logcat', '-d').includes(refreshToken!)).toBe(false)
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
  await openKeyboard('La contraseña', (node) => node.includes('password="true"'))
  await expect(page.getByLabel('Contraseña')).toBeFocused()
  await expect(page.getByLabel('Contraseña')).toBeInViewport({ ratio: 1 })
  pressBack()
})

// The last one, because the picker of photos is not the same in every version of Android.
test('vuelve a ingresar y elige su foto con el selector del sistema', async () => {
  await submitLogin(page, SEED_CANDIDATE, SEED_PASSWORD)
  await goTo('Perfil')
  await page.locator('label', { hasText: /(Subir|Cambiar) foto/ }).click()
  await tapNative(
    PHOTO_NAME,
    // By its name in the one of files. The one of photos only says when it was taken.
    (node) => node.includes(`text="${PHOTO_NAME}"`) || /content-desc="Photo taken/.test(node),
  )
  await expect(page.getByText('Guardamos tu foto.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Tu foto de perfil' })).toBeVisible()
})
