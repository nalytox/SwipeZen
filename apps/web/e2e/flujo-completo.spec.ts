import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import { button } from './pages/candidate/applications'
import { COMPANY, OWN_DECK, OWN_SALARY, RESUME_NAME, test } from './pages/candidate/offers'
import { heading, onCard, openDeck } from './pages/employer/applications'
import {
  expectCleanLayout,
  expectStatus,
  field,
  requiredJob,
  writeJob,
} from './pages/employer/jobForm'
import { offerCard, PANEL } from './pages/employer/jobsPanel'
import { expectNothingCut } from './pages/employer/layout'
import { menu, register } from './support/auth'
import { letCardSettle } from './support/deck'
import { mouseDrag, touchDrag } from './support/drag'

const API_URL = 'http://localhost:3000/api/v1'

const REQUIRED_QUESTION = '¿Has trabajado antes con vidrio soplado?'
const OPTIONAL_QUESTION = '¿Puedes empezar este mes?'
const LETTER = 'Quiero aprender el oficio y tengo manos pacientes.'
// Not the ones of any other test, so seeing them anywhere can only come from this profile.
const COMPANY_EMAIL = 'talento.vitral@example.com'
const COMPANY_PHONE = '+56 72 200 0417'
// The one own.signUp() writes in the profile.
const PERSON = { name: 'Rocío Paredes', phone: '+56 9 0000 0000' }

const telOf = (phone: string) => `tel:${phone.replaceAll(' ', '')}`

// The whole document, so that a link or a hidden element counts too.
async function expectNowhere(page: Page, ...texts: string[]) {
  const html = await page.content()
  for (const text of texts) expect(html).not.toContain(text)
}

async function expectContact(page: Page, name: string, email: string, phone: string) {
  const match = page.getByRole('article').filter({ hasText: name })
  await expect(match).toHaveCount(1)
  await expect(match.getByRole('link', { name: email })).toHaveAttribute('href', `mailto:${email}`)
  await expect(match.getByRole('link', { name: phone })).toHaveAttribute('href', telOf(phone))
}

async function expectWholeScreen(page: Page) {
  await expectCleanLayout(page)
  await expectNothingCut(page)
}

test('de publicar una oferta a ver el contacto del Match, con los dos roles', async ({
  page,
  browser,
  isMobile,
  own,
}) => {
  // Two people and some twenty screens do not fit in the time of a single screen.
  test.slow()
  const employerContext = await browser.newContext()
  const employer = await employerContext.newPage()
  // The clean up of `own` finds the offers to delete by this company name.
  const companyName = COMPANY.name
  const title = `Aprendiz de vitrales ${randomUUID().slice(0, 8)}`
  let companyLogin = ''
  let personEmail = ''

  const expectNoPersonContact = () => expectNowhere(employer, personEmail, PERSON.phone)
  const expectNoCompanyContact = () =>
    expectNowhere(page, COMPANY_EMAIL, COMPANY_PHONE, companyLogin)

  await test.step('la empresa crea su cuenta y completa su perfil', async () => {
    const registration = employer.waitForRequest(`${API_URL}/auth/register`)
    await register(employer, /busco talento/i)
    companyLogin = (await registration).postDataJSON().email
    await expect(employer).toHaveURL(PANEL)

    await menu(employer, 'Empresa').getByRole('link', { name: 'Perfil' }).click()
    for (const [label, value] of [
      ['Nombre de la empresa *', companyName],
      ['Descripción', 'Hacemos y restauramos vitrales.'],
      ['Ciudad', 'Rancagua'],
      ['País', 'Chile'],
      ['Correo de contacto', COMPANY_EMAIL],
      ['Teléfono', COMPANY_PHONE],
    ] as const) {
      await field(employer, label).fill(value)
    }
    await button(employer, 'Guardar perfil').click()
    await expect(employer.getByText('Guardamos el perfil de tu empresa.')).toBeVisible()
  })

  await test.step('la empresa publica una oferta con dos preguntas', async () => {
    await menu(employer, 'Empresa').getByRole('link', { name: 'Ofertas' }).click()
    await employer.getByRole('link', { name: 'Nueva oferta' }).click()
    await writeJob(employer, {
      ...requiredJob(),
      'Título *': title,
      'Empresa *': companyName,
      'Sueldo desde': String(OWN_SALARY),
      Hasta: String(OWN_SALARY + 5_000),
      Moneda: 'USD',
    })
    for (const [index, text] of [REQUIRED_QUESTION, OPTIONAL_QUESTION].entries()) {
      await button(employer, 'Agregar pregunta').click()
      await field(employer, `Pregunta ${index + 1} *`).fill(text)
    }
    await employer
      .getByRole('group', { name: 'Pregunta 2', exact: true })
      .getByRole('checkbox', { name: 'Respuesta obligatoria' })
      .uncheck()
    const saved = employer.waitForResponse(
      (response) => response.url().endsWith('/questions') && response.request().method() === 'PUT',
    )
    await button(employer, 'Publicar').click()
    expect((await saved).ok()).toBe(true)
    await expectStatus(employer, 'Activa.')
  })

  await test.step('la persona crea su cuenta y deja su perfil listo, con CV', async () => {
    await own.signUp({ isReady: true })
    const session = await page.request.post(`${API_URL}/auth/refresh`)
    personEmail = (await session.json()).user.email
  })

  await test.step('la persona acepta la oferta en Explorar con un swipe', async () => {
    await page.goto(OWN_DECK)
    const card = page.getByRole('group', { name: 'Ofertas: tarjeta actual' })
    await expect(card.getByRole('heading')).toHaveText(title)
    await expectNoCompanyContact()
    const swiped = page.waitForResponse('**/api/v1/feed/jobs/*/swipe')
    if (isMobile) await touchDrag(card, 160)
    else await mouseDrag(page, card, 160)
    expect((await swiped).status()).toBe(204)
  })

  await test.step('la persona responde, escribe la carta, revisa y confirma', async () => {
    await menu(page, 'Candidato').getByRole('link', { name: 'Por completar' }).click()
    // Not exact: the company may come after the title.
    await page.getByRole('button', { name: `Postular a ${title}` }).click()

    await expect(heading(page)).toHaveText('Dos preguntas')
    await expect(page.getByRole('main').locator('legend')).toHaveText([
      REQUIRED_QUESTION,
      `${OPTIONAL_QUESTION} (opcional)`,
    ])
    for (const [question, value] of [
      [REQUIRED_QUESTION, 'Sí'],
      [OPTIONAL_QUESTION, 'No'],
    ] as const) {
      await page.getByRole('group', { name: question }).getByText(value, { exact: true }).click()
    }
    await button(page, 'Siguiente').click()
    await expect(heading(page)).toHaveText('Revisa tus respuestas')
    await button(page, 'Siguiente').click()
    await expect(heading(page)).toHaveText('Carta de interés')
    await page.getByLabel(/Cuenta por qué te interesa/).fill(LETTER)
    await button(page, 'Siguiente').click()
    await expect(heading(page)).toHaveText('Resumen')
    for (const text of [title, companyName, LETTER, RESUME_NAME, `${REQUIRED_QUESTION} Sí`]) {
      await expect(page.getByRole('main')).toContainText(text)
    }
    await expectNoCompanyContact()
    await button(page, 'Siguiente').click()
    await expect(heading(page)).toHaveText('Confirma tu postulación')
    await button(page, 'Confirmar postulación').click()
    await expect(heading(page)).toHaveText('Postulación enviada')
  })

  await test.step('la empresa lee las respuestas y la carta, y acepta desde el mazo', async () => {
    await employer.goto(PANEL)
    await expect(offerCard(employer, title)).toContainText('1 por revisar')
    await openDeck(employer, title)
    await expect(onCard(employer)).toHaveText(PERSON.name)
    await expectNoPersonContact()

    // On a desktop it is next to the card.
    if (isMobile) {
      await employer.getByRole('link', { name: `Ver detalle de ${PERSON.name}` }).click()
      await expect(heading(employer)).toHaveText(PERSON.name)
    }
    const main = employer.getByRole('main')
    await expect(main.getByRole('term')).toHaveText([REQUIRED_QUESTION, OPTIONAL_QUESTION])
    await expect(main.getByRole('definition')).toHaveText(['Sí', 'No'])
    await expect(main).toContainText(LETTER)
    await expectNoPersonContact()

    if (isMobile) await employer.getByRole('link', { name: 'Volver a postulantes' }).click()
    await expect(onCard(employer)).toHaveText(PERSON.name)
    await letCardSettle(employer)
    const reviewed = employer.waitForResponse('**/api/v1/employer/applications/*/review')
    await button(employer, 'Aceptar').click()
    expect((await reviewed).status()).toBe(200)
    await expect(
      employer.getByRole('heading', { name: 'No quedan postulantes por revisar' }),
    ).toBeVisible()
    await expectNoPersonContact()
  })

  await test.step('antes de confirmar, ninguna de las dos ve el contacto de la otra', async () => {
    await menu(employer, 'Empresa').getByRole('link', { name: 'Matches' }).click()
    await expect(employer.getByRole('heading', { name: 'Aún no tienes Matches' })).toBeVisible()
    await expectNoPersonContact()

    await menu(page, 'Candidato').getByRole('link', { name: 'Matches' }).click()
    await expect(page.getByRole('heading', { name: 'Aún no tienes Matches' })).toBeVisible()
    await expectNoCompanyContact()
  })

  await test.step('la persona confirma el Match y ve el contacto de la empresa', async () => {
    await menu(page, 'Candidato').getByRole('link', { name: 'Postulaciones' }).click()
    const confirm = button(page, `Confirmar Match con ${companyName} por ${title}`)
    await expect(confirm).toBeVisible()
    await expectNoCompanyContact()
    await confirm.click()
    await expect(heading(page)).toHaveText('Hay Match')
    await expect(page.getByRole('main')).toContainText(companyName)
    await expectWholeScreen(page)
    await expectNowhere(page, companyLogin)

    await page.getByRole('link', { name: 'Ver contacto' }).click()
    await expectContact(page, companyName, COMPANY_EMAIL, COMPANY_PHONE)
    await expectWholeScreen(page)
    await expectNowhere(page, companyLogin)
  })

  await test.step('la empresa ve el Match con el contacto y abre la postulación', async () => {
    await employer.reload()
    await expectContact(employer, PERSON.name, personEmail, PERSON.phone)
    await expectWholeScreen(employer)
    await employer.getByRole('link', { name: PERSON.name, exact: true }).click()
    await expect(heading(employer)).toHaveText(PERSON.name)
    await expect(employer.getByRole('main')).toContainText(LETTER)
    await expect(employer.getByRole('main')).toContainText(title)
  })

  await employerContext.close()
})
