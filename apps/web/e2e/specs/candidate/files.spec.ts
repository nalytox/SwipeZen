import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow, menu, register } from '../../support/auth'

const MEGABYTE = 1024 * 1024
const ONLY_RESUME_MISSING = 'Para postular solo te falta subir tu CV.'
const LOST = 'No sabemos si se guardó tu CV. No pudimos conectar con el servidor.'
const ALL_READY = 'Tienes todo para postular.'

function pdf(name: string, text: string, size = 0) {
  const content = Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`)
  const buffer = Buffer.concat([content, Buffer.alloc(Math.max(0, size - content.length))])
  return { name, mimeType: 'application/pdf', buffer }
}

// A flat square drawn by the browser. The side tells one photo from another.
async function photo(page: Page, name: string, side: number) {
  const base64 = await page.evaluate((size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const context = canvas.getContext('2d')!
    context.fillStyle = 'teal'
    context.fillRect(0, 0, size, size)
    return canvas.toDataURL('image/png').split(',')[1]!
  }, side)
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

async function createProfile(page: Page) {
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()
  for (const [label, value] of [
    ['Nombre *', 'Rocío'],
    ['Apellido *', 'Paredes'],
    ['Teléfono', '+56 9 0000 0000'],
    ['Ciudad', 'San Fernando'],
    ['País', 'Chile'],
    ['Profesión', 'Técnica en refrigeración'],
  ] as const) {
    await page.getByLabel(label).fill(value)
  }
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText(ONLY_RESUME_MISSING, { exact: true })).toBeVisible()
}

function resumeLink(scope: Page | Locator, name: string) {
  return scope.getByRole('button', { name: `Descargar ${name}`, exact: true })
}

async function expectDownload(page: Page, file: ReturnType<typeof pdf>) {
  const download = page.waitForEvent('download')
  await resumeLink(page, file.name).click()
  const saved = await download
  expect(saved.suggestedFilename()).toBe(file.name)
  expect((await readFile(await saved.path())).equals(file.buffer)).toBe(true)
}

async function expectPhoto(page: Page, side: number) {
  const image = page.getByRole('img', { name: 'Tu foto de perfil' })
  await expect(image).toBeVisible()
  await expect(image).toHaveJSProperty('naturalWidth', side)
}

test('sube su CV y otra versión, descarga las dos y siguen ahí al recargar', async ({ page }) => {
  const first = pdf('CV Rocio 2025.pdf', 'primera version')
  const second = pdf('CV Rocio 2026.pdf', 'segunda version')
  const previous = page.getByRole('list', { name: 'Versiones anteriores' })
  await createProfile(page)
  await expect(page.getByText('Aún no subes tu CV.')).toBeVisible()

  await page.getByLabel('Subir CV').setInputFiles(first)
  await expect(page.getByText('Guardamos tu CV.')).toBeVisible()
  await expect(page.getByText(ALL_READY, { exact: true })).toBeVisible()
  await expect(page.getByText(ONLY_RESUME_MISSING)).toHaveCount(0)
  await expect(resumeLink(page, first.name)).toBeVisible()
  await expect(previous).toHaveCount(0)

  await page.getByLabel('Subir otra versión').setInputFiles(second)
  await expect(resumeLink(previous, first.name)).toBeVisible()

  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expect(page.getByText(ALL_READY, { exact: true })).toBeVisible()
    await expect(previous.getByRole('listitem')).toHaveCount(1)
    await expect(resumeLink(previous, first.name)).toBeVisible()
    await expect(resumeLink(previous, second.name)).toHaveCount(0)
    await expect(resumeLink(page, second.name)).toHaveAccessibleDescription(/^Vigente/)
    await expectDownload(page, second)
    await expectDownload(page, first)
  }
  await expectNoHorizontalOverflow(page)
})

test('sube su foto, la cambia y la nueva sigue ahí al recargar', async ({ page }) => {
  await createProfile(page)
  await expect(page.getByText('Aún no subes tu foto.')).toBeVisible()

  await page.getByLabel('Subir foto').setInputFiles(await photo(page, 'primera.png', 80))
  await expect(page.getByText('Guardamos tu foto.')).toBeVisible()
  await expectPhoto(page, 80)

  await page.getByLabel('Cambiar foto').setInputFiles(await photo(page, 'segunda.png', 120))
  await expectPhoto(page, 120)

  await page.reload()
  await expectPhoto(page, 120)
  await expectNoHorizontalOverflow(page)
})

test('un CV que no sirve muestra su error, y después se puede subir uno bueno', async ({
  page,
}) => {
  await createProfile(page)
  const input = page.getByLabel('Subir CV')
  const alert = page.getByRole('alert')

  await input.setInputFiles({ name: 'cv.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') })
  await expect(alert).toHaveText('El CV tiene que ser un PDF.')

  await input.setInputFiles(pdf('enorme.pdf', 'enorme', 5 * MEGABYTE + 1))
  await expect(alert).toHaveText('El CV puede pesar hasta 5 MB.')

  // It says that it is a PDF, so only the API can tell.
  await input.setInputFiles({
    name: 'falso.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('esto no es un PDF'),
  })
  await expect(alert).toContainText('Ese tipo de archivo no está permitido.')
  await expect(input).toHaveAccessibleDescription(/no está permitido/)
  await expect(page.getByText('Aún no subes tu CV.')).toBeVisible()
  await expectNoHorizontalOverflow(page)

  const good = pdf('bueno.pdf', 'justo en el limite', 5 * MEGABYTE)
  await input.setInputFiles(good)
  await expect(resumeLink(page, good.name)).toBeVisible()
  await expect(alert).toHaveCount(0)
  await expect(page.getByText(ALL_READY, { exact: true })).toBeVisible()
})

test('una foto que no sirve muestra su error, y después se puede subir una buena', async ({
  page,
}) => {
  await createProfile(page)
  const input = page.getByLabel('Subir foto')
  const alert = page.getByRole('alert')

  await input.setInputFiles({
    name: 'foto.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a'),
  })
  await expect(alert).toHaveText('La foto tiene que ser JPG, PNG o WebP.')

  await input.setInputFiles({
    name: 'enorme.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(3 * MEGABYTE + 1),
  })
  await expect(alert).toHaveText('La foto puede pesar hasta 3 MB.')

  await input.setInputFiles({
    name: 'falsa.png',
    mimeType: 'image/png',
    buffer: Buffer.from('esto no es una imagen'),
  })
  await expect(alert).toContainText('Ese tipo de archivo no está permitido.')
  await expect(page.getByText('Aún no subes tu foto.')).toBeVisible()

  await input.setInputFiles(await photo(page, 'buena.png', 80))
  await expectPhoto(page, 80)
  await expect(alert).toHaveCount(0)
})

test('con el teclado llega a los controles y sube la foto y el CV', async ({ page }) => {
  // Playwright only catches the chooser once something listens, and it starts too late if the first
  // listener comes together with the Enter.
  page.on('filechooser', () => {})
  await createProfile(page)
  await expect(page.getByRole('button', { name: 'Editar perfil' })).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Subir foto')).toBeFocused()
  const photoChooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await photoChooser).setFiles(await photo(page, 'teclado.png', 80))
  await expectPhoto(page, 80)
  await expect(page.getByLabel('Cambiar foto')).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Subir CV')).toBeFocused()
  const resumeChooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await resumeChooser).setFiles(pdf('teclado.pdf', 'teclado'))
  await expect(resumeLink(page, 'teclado.pdf')).toBeVisible()
  await expect(page.getByLabel('Subir otra versión')).toBeFocused()
})

test('editar el perfil conserva la foto y el CV', async ({ page }) => {
  await createProfile(page)
  await page.getByLabel('Subir foto').setInputFiles(await photo(page, 'foto.png', 80))
  await expectPhoto(page, 80)
  await page.getByLabel('Subir CV').setInputFiles(pdf('cv.pdf', 'cv'))
  await expect(resumeLink(page, 'cv.pdf')).toBeVisible()

  await page.getByRole('button', { name: 'Editar perfil' }).click()
  await page.getByLabel('Profesión').fill('Jefa de mantención')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()

  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expect(page.getByText('Jefa de mantención')).toBeVisible()
    await expectPhoto(page, 80)
    await expect(resumeLink(page, 'cv.pdf')).toBeVisible()
    await expect(page.getByText(ALL_READY, { exact: true })).toBeVisible()
  }
})

test('si el CV no carga, el perfil sigue a la vista y se puede reintentar', async ({ page }) => {
  await createProfile(page)
  await page.route('**/api/v1/candidates/me/resumes', (route) => route.abort())
  await page.reload()

  await expect(page.getByText('No pudimos cargar tu CV')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Rocío Paredes' })).toBeVisible()
  await expect(
    page.getByText('Tus datos están completos para postular.', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/subir tu CV|Tienes todo/)).toHaveCount(0)
  await expectNoHorizontalOverflow(page)

  await page.unroute('**/api/v1/candidates/me/resumes')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByText('Aún no subes tu CV.')).toBeVisible()
})

test('una subida o una descarga que se corta avisa y se puede repetir', async ({ page }) => {
  const file = pdf('cv.pdf', 'cv')
  await createProfile(page)
  await page.route('**/api/v1/candidates/me/resume', async (route) => {
    await expect(page.getByRole('progressbar', { name: 'Subiendo tu CV' })).toBeVisible()
    await route.abort()
  })
  await page.getByLabel('Subir CV').setInputFiles(file)
  await expect(page.getByRole('alert')).toHaveText(LOST)
  await expect(page.getByRole('progressbar')).toHaveCount(0)

  await page.unroute('**/api/v1/candidates/me/resume')
  await page.getByLabel('Subir CV').setInputFiles(file)
  await expect(resumeLink(page, file.name)).toBeVisible()

  await page.route('**/api/v1/files/*', (route) => route.abort())
  await resumeLink(page, file.name).click()
  await expect(page.getByText(/No pudimos descargar tu CV\./)).toBeVisible()

  await page.unroute('**/api/v1/files/*')
  await expectDownload(page, file)
})

test('si sale de Perfil y la subida falla, un aviso dice qué pasó', async ({ page }) => {
  await createProfile(page)
  let fail = () => {}
  const left = new Promise<void>((resolve) => (fail = resolve))
  await page.route('**/api/v1/candidates/me/resume', async (route) => {
    await left
    await route.abort()
  })
  await page.getByLabel('Subir CV').setInputFiles(pdf('cv.pdf', 'cv'))
  await expect(page.getByRole('progressbar', { name: 'Subiendo tu CV' })).toBeVisible()

  await menu(page, 'Candidato').getByRole('link', { name: 'Matches' }).click()
  await expect(page.getByRole('heading', { name: 'Tu perfil' })).toHaveCount(0)
  const notice = page.getByText(LOST)
  await expect(notice).toHaveCount(0)
  fail()
  await expect(notice).toBeVisible()

  await page.unroute('**/api/v1/candidates/me/resume')
  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()
  await expect(page.getByText('Aún no subes tu CV.')).toBeVisible()
})
