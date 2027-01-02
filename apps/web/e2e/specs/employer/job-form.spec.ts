import { expect, type Locator } from '@playwright/test'
import {
  expectNoHorizontalOverflow,
  loginAs,
  SEED_CANDIDATE,
  SEED_EMPLOYER,
} from '../../support/auth'
import {
  button,
  completeJob,
  EDIT_JOB,
  expectCleanLayout,
  expectJob,
  expectStatus,
  field,
  isList,
  type JobText,
  NEW_JOB,
  PROFILE,
  requiredJob,
  test,
  writeJob,
} from '../../pages/employer/jobForm'

const STATUS = '**/api/v1/employer/jobs/*/status'

// No other offer pays this much in pesos, so here are only the ones of the test. The distance is from
// San Fernando, and it only works if the form saved the comuna and not just its name.
const DECK = '/candidato?sueldo=9000000&distancia=5&comuna=06301'

test('una oferta va de borrador a eliminada, y el candidato la ve solo mientras está activa', async ({
  page,
  browser,
  own,
  company,
}) => {
  const job = { ...completeJob(), 'Sueldo desde': '9.000.000', Hasta: '9.500.000' }
  const title = job['Título *']
  // Published before the one of the company: when it is on top, the other is not in the deck.
  await own.createOffers([
    { title: 'Tapicera', salaryMax: 9_000_000, salaryCurrency: 'CLP', comunaCode: '06301' },
  ])
  const candidate = await browser.newPage()
  await loginAs(candidate, SEED_CANDIDATE)
  await expect(candidate).toHaveURL('/candidato')
  const topCard = candidate.getByRole('group', { name: 'Ofertas: tarjeta actual' })
  const expectOnTop = async (text: string) => {
    await candidate.goto(DECK)
    await expect(topCard.getByRole('heading')).toHaveText(text)
  }

  await company.signUp()
  await page.goto('/empresa')
  await page.getByRole('link', { name: 'Nueva oferta' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nueva oferta')
  await expect(field(page, 'Empresa *')).toHaveValue(PROFILE.companyName)
  await expectCleanLayout(page)
  await writeJob(page, job)
  await button(page, 'Borrador').click()
  await expect(page.getByText('Guardamos el borrador.')).toBeVisible()
  await expect(page).toHaveURL(EDIT_JOB)
  const address = page.url()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar oferta')
  await expectStatus(page, 'Borrador, sin publicar.')
  await expectJob(page, job)
  await expectCleanLayout(page)
  await expectOnTop('Tapicera')

  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  await expectCleanLayout(page)
  await expectOnTop(title)
  await expect(topCard).toContainText('Tres Hornos Colchagua')
  await expect(topCard).toContainText('$9.000.000 a 9.500.000')
  await expect(topCard).toContainText('Híbrido en San Fernando')
  await expectNoHorizontalOverflow(candidate)

  await button(page, 'Pausar').click()
  await expectStatus(page, 'Pausada.')
  await expectCleanLayout(page)
  await expectOnTop('Tapicera')

  await button(page, 'Volver a publicar').click()
  await expectStatus(page, 'Activa.')
  await expectOnTop(title)

  const dialog = page.getByRole('dialog')
  await button(page, 'Cerrar oferta').click()
  await expect(dialog).toContainText('Dejará de aparecer en Explorar y no se puede volver a abrir.')
  await expectCleanLayout(page)
  await button(dialog, 'Cerrar oferta').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Oferta cerrada')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Oferta cerrada')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(title)
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expectCleanLayout(page)
  await expectOnTop('Tapicera')

  await button(page, 'Eliminar oferta').click()
  await expect(dialog).toContainText('No se puede deshacer.')
  await expectCleanLayout(page)
  await button(dialog, 'Eliminar oferta').click()
  await expect(page.getByText('Eliminamos la oferta.')).toBeVisible()
  await expect(page).toHaveURL('/empresa')
  await page.goto(address)
  await expect(page.getByRole('heading', { name: 'No encontramos esa oferta' })).toBeVisible()
  await expectCleanLayout(page)
  await candidate.close()
})

// The arrows change a list without opening it.
async function chooseWithArrows(list: Locator, option: string) {
  const options = await list.locator('option').allTextContents()
  const target = options.findIndex((text) => text.trim() === option)
  const current = await list.evaluate((element: HTMLSelectElement) => element.selectedIndex)
  for (let i = current; i < target; i++) await list.page().keyboard.press('ArrowDown')
}

test('se escribe y se publica solo con el teclado', async ({ page, company }) => {
  const job = completeJob()
  // Written in a hurry: the form puts the capital letters, the region and the dots.
  const typed = {
    ...job,
    'Comuna *': 'san fernando',
    'Sueldo desde': '1200000',
    Hasta: '1500000',
  }
  await company.signUp()
  await page.goto(NEW_JOB)
  await field(page, 'Título *').focus()

  for (const [label, value] of Object.entries(typed)) {
    const control = field(page, label)
    await expect(control).toBeFocused()
    if (typeof value === 'boolean') await page.keyboard.press('Space')
    else if (await isList(control)) await chooseWithArrows(control, value)
    else await page.keyboard.type(value)
    await page.keyboard.press('Tab')
    if (label === 'Abierta a inclusión laboral') {
      await expect(button(page, 'Agregar pregunta')).toBeFocused()
      await page.keyboard.press('Tab')
    }
  }
  await expect(button(page, 'Borrador')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Publicar')).toBeFocused()
  await page.keyboard.press('Enter')

  await expectStatus(page, 'Activa.')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expectJob(page, job)
})

test('los errores salen todos juntos, el foco va al primero y al corregirlos se guarda', async ({
  page,
  company,
}) => {
  const required = 'Este campo es obligatorio.'
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, {
    'Empresa *': '',
    'Comuna *': 'Narnia',
    'Sueldo desde': '900.000',
    Hasta: '800.000',
  })
  await button(page, 'Publicar').click()

  await expect(field(page, 'Título *')).toBeFocused()
  for (const [label, message] of [
    ['Título *', required],
    ['Empresa *', required],
    ['Modalidad *', 'Elige una modalidad.'],
    ['Comuna *', 'Elige una comuna de la lista.'],
    ['Contrato *', 'Elige un tipo de contrato.'],
    ['Jornada *', 'Elige una jornada.'],
    ['Categoría *', 'Elige una categoría de la lista.'],
    ['Hasta', 'El sueldo máximo no puede ser menor que el mínimo.'],
    ['Resumen *', `${required} Lo primero que se lee en la tarjeta. Hasta 300 caracteres.`],
    ['Años de experiencia *', 'Elige la experiencia que pides.'],
    ['Experiencia *', required],
    ['Perfil *', required],
    ['Funciones *', required],
  ] as const) {
    await expect(field(page, label), label).toHaveAccessibleDescription(message)
  }
  await expectCleanLayout(page)

  await writeJob(page, { ...requiredJob(), 'Comuna *': 'Narnia' })
  await button(page, 'Publicar').click()
  await expect(field(page, 'Comuna *')).toBeFocused()
  await expect(page.getByText(required)).toHaveCount(0)
  await expect(page.getByText('Elige una comuna de la lista.')).toBeVisible()
  await expect(page.getByText('El sueldo máximo no puede ser menor que el mínimo.')).toBeVisible()
  await expectJob(page, { 'Comuna *': 'Narnia', Hasta: '800.000' })
  await expect(page).toHaveURL(NEW_JOB)

  await writeJob(page, { 'Comuna *': 'San Fernando', Hasta: '1.000.000' })
  await button(page, 'Borrador').click()
  await expect(page.getByText('Guardamos el borrador.')).toBeVisible()
  await expectStatus(page, 'Borrador, sin publicar.')
  await expect(page).toHaveURL(EDIT_JOB)
})

test('guardar con Enter deja el foco y la página donde estaban', async ({ page, company }) => {
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, requiredJob())
  await button(page, 'Borrador').click()
  await expect(page).toHaveURL(EDIT_JOB)

  await page.goto(page.url())
  const title = field(page, 'Título *')
  await title.fill('Analista de ventas')
  await title.press('Enter')
  await expect(page.getByText('Guardamos el borrador.')).toBeVisible()
  await expect(title).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('una oferta remota se publica sin comuna', async ({ page, company }) => {
  const job: JobText = { ...requiredJob(), 'Modalidad *': 'Remoto' }
  delete job['Comuna *']
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await expect(field(page, 'Comuna')).toHaveAccessibleDescription('Opcional en un trabajo remoto.')
  await expectCleanLayout(page)

  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')

  await page.reload()
  await expectStatus(page, 'Activa.')
  await expectJob(page, { ...job, Comuna: '' })
})

test('si no se pudo publicar, la oferta queda guardada y reintentar no crea otra', async ({
  page,
  company,
}) => {
  const job = requiredJob()
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await page.route(STATUS, (route) => route.abort())
  await button(page, 'Publicar').click()

  const alert = page.getByRole('alert')
  await expect(alert).toHaveText(
    'Tu oferta quedó guardada, pero no pudimos confirmar si se publicó. No pudimos conectar con el servidor.',
  )
  await expect(alert).toBeInViewport({ ratio: 1 })
  await expect(page).toHaveURL(EDIT_JOB)
  await expectStatus(page, 'Borrador, sin publicar.')
  await expect(button(page, 'Publicar')).toBeFocused()
  await expectCleanLayout(page)
  const address = page.url()

  await page.unroute(STATUS)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  await expect(alert).toHaveCount(0)
  await expect(page).toHaveURL(address)
  expect(company.created).toHaveLength(1)

  await page.reload()
  await expectStatus(page, 'Activa.')
  await expectJob(page, job)
})

test('la dirección de una oferta de otra empresa no muestra sus datos', async ({
  page,
  browser,
  company,
}) => {
  const job = completeJob()
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await button(page, 'Borrador').click()
  await expect(page).toHaveURL(EDIT_JOB)

  const other = await browser.newPage()
  await loginAs(other, SEED_EMPLOYER)
  await expect(other).toHaveURL('/empresa')
  await other.goto(page.url())
  await expect(other.getByRole('heading', { name: 'No encontramos esa oferta' })).toBeVisible()
  await expect(other.getByText(job['Título *'])).toHaveCount(0)
  await expect(other.getByRole('textbox')).toHaveCount(0)
  await expect(button(other, 'Eliminar oferta')).toHaveCount(0)
  await expectCleanLayout(other)
  await other.close()

  // It does exist, and its company still sees it.
  await page.reload()
  await expectJob(page, job)
})
