import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import type { ApplicationForEmployer, MatchDetail } from '@swipzen/shared/common'
import { offerWithApplicants, onCard, openDeck } from '../../pages/employer/applications'
import { button, expectCleanLayout, test } from '../../pages/employer/jobForm'
import { JOBS_REQUEST, PANEL } from '../../pages/employer/jobsPanel'
import { expectNothingCut } from '../../pages/employer/layout'
import { loginAs, menu } from '../../support/auth'
import { setTextSize } from '../../support/textSize'

const API_URL = 'http://localhost:3000/api/v1'
const PATH = '/empresa/matches'
// The only company of the seed with a Match.
const SEED_MATCHED_EMPLOYER = 'empresa2@example.com'
// The "*" takes the query too.
const MATCHES_REQUEST = '**/api/v1/matches*'

const loading = (page: Page) => page.getByRole('status').filter({ hasText: 'Buscando tus Matches' })
const empty = (page: Page) => page.getByRole('heading', { name: 'Aún no tienes Matches' })
const names = (page: Page) => page.getByRole('main').getByRole('article').getByRole('heading')
const filter = (page: Page) => page.getByLabel('Oferta', { exact: true })
const more = (page: Page) => button(page, 'Ver más')

async function goToMatches(page: Page) {
  await menu(page, 'Empresa').getByRole('link', { name: 'Matches' }).click()
  await expect(page).toHaveURL(PATH)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Matches')
}

function mockJob(title: string, matches: number) {
  const counts = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: matches }
  return { id: randomUUID(), title, status: 'ACTIVE', counts }
}

function mockMatch(
  name: string,
  job: { id: string; title: string },
  contact: Partial<MatchDetail['counterpartContact']> = {},
): MatchDetail {
  return {
    id: randomUUID(),
    createdAt: '2026-12-28T15:00:00.000Z',
    applicationId: randomUUID(),
    jobOffer: { id: job.id, title: job.title },
    counterpart: { name, avatarFileId: null },
    counterpartContact: {
      email: `${name.split(' ')[0]!.toLowerCase()}@example.com`,
      phone: '+56 9 0000 0000',
      ...contact,
    },
  }
}

const mockMatches = (count: number, job: { id: string; title: string }, prefix: string) =>
  Array.from({ length: count }, (_, index) => mockMatch(`${prefix} ${index + 1}`, job))

test('de punta a punta: el Match aparece cuando la persona confirma, y solo a su empresa', async ({
  page,
  company,
  own,
}) => {
  // Signed up first, so that the fixture deletes the offer as the company that owns it.
  const otherEmail = await company.signUp()
  const person = { firstName: 'Elena', lastName: 'Rojas', phone: '+56 9 8765 4321' }
  const { title, applicants } = await offerWithApplicants(page, company, own, [person])
  const [elena] = applicants

  await openDeck(page, title)
  await expect(onCard(page)).toHaveText(elena!.name)
  const reviewed = page.waitForResponse((response) => response.url().endsWith('/review'))
  await button(page, 'Aceptar').click()
  expect((await reviewed).status()).toBe(200)

  await goToMatches(page)
  await expect(empty(page)).toBeVisible()
  await expect(
    page.getByText('Cuando una persona que aceptaste confirme, verás aquí su contacto.'),
  ).toBeVisible()
  await expect(names(page)).toHaveCount(0)
  await expectCleanLayout(page)
  await page.getByRole('link', { name: 'Ir a Ofertas' }).click()
  await expect(page).toHaveURL(PANEL)

  const confirmed = await page.request.post(`${API_URL}/matches`, {
    headers: elena!.headers,
    data: { applicationId: elena!.applicationId },
  })
  expect(confirmed.status()).toBe(201)

  await goToMatches(page)
  const expectContact = async () => {
    await expect(names(page)).toHaveText([elena!.name])
    const match = page.getByRole('article')
    await expect(match).toContainText(title)
    await expect(match.getByRole('link', { name: elena!.email })).toHaveAttribute(
      'href',
      `mailto:${elena!.email}`,
    )
    await expect(match.getByRole('link', { name: person.phone })).toHaveAttribute(
      'href',
      'tel:+56987654321',
    )
    await expect(filter(page)).toHaveCount(0)
    await expect(more(page)).toHaveCount(0)
    await expect(page.getByText('Datos de ejemplo')).toHaveCount(0)
  }
  await expectContact()
  await expectCleanLayout(page)
  await page.reload()
  await expectContact()

  await page.getByRole('link', { name: elena!.name, exact: true }).click()
  await expect(page).toHaveURL(`/empresa/postulaciones/${elena!.applicationId}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(elena!.name)
  await expect(button(page, 'Ver su CV')).toBeEnabled()
  await expectCleanLayout(page)
  await page.getByRole('link', { name: 'Volver a Matches' }).click()
  await expectContact()

  await page.context().clearCookies()
  await loginAs(page, otherEmail)
  await expect(page).toHaveURL(PANEL)
  await goToMatches(page)
  await expect(empty(page)).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText(elena!.name)
  await expect(page.getByRole('main')).not.toContainText(elena!.email)
})

test('si la lista no carga, lo dice, y "Reintentar" la trae', async ({ page }) => {
  // Held, to see the screen while it loads.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(MATCHES_REQUEST, async (route) => {
    await held
    await route.fulfill({
      status: 500,
      json: { error: { code: 'INTERNAL', message: 'Algo falló en el servidor.' } },
    })
  })
  // Only reads: the Match of the seed stays as it is.
  await loginAs(page, SEED_MATCHED_EMPLOYER)
  await expect(page).toHaveURL(PANEL)
  await goToMatches(page)
  await expect(loading(page)).toBeVisible()
  await expect(empty(page)).toHaveCount(0)
  release()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('No pudimos cargar tus Matches')
  await expect(alert).toContainText('Algo falló en el servidor.')
  await expect(loading(page)).toHaveCount(0)
  await expect(empty(page)).toHaveCount(0)
  await expectCleanLayout(page)

  await page.unroute(MATCHES_REQUEST)
  await page.route(MATCHES_REQUEST, (route) => route.abort())
  await button(page, 'Reintentar').click()
  await expect(alert).toContainText('No pudimos conectar con el servidor.')

  await page.unroute(MATCHES_REQUEST)
  await button(page, 'Reintentar').focus()
  await page.keyboard.press('Enter')
  await expect(names(page).first()).toBeVisible()
  await expect(alert).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('con muchos Matches se filtra por oferta y "Ver más" trae el resto', async ({
  page,
  company,
}) => {
  const front = mockJob('Desarrollo web', 4)
  const support = mockJob('Soporte a clientes', 2)
  let jobs = [front, support]
  const frontPage = mockMatches(3, front, 'Frontal')
  const rest = mockMatches(2, front, 'Siguiente')
  const all = [...frontPage, ...mockMatches(2, support, 'Soporte')]
  const cursor = frontPage.at(-1)!.id
  const asked: string[] = []
  await page.route(JOBS_REQUEST, (route) => route.fulfill({ json: jobs }))
  await page.route(MATCHES_REQUEST, (route) => {
    const url = new URL(route.request().url())
    asked.push(url.search)
    if (!url.searchParams.has('jobOfferId'))
      return route.fulfill({ json: { items: all, nextCursor: null } })
    return route.fulfill({
      json: url.searchParams.has('cursor')
        ? // With one that was already shown, which must not show twice.
          { items: [frontPage[2], ...rest], nextCursor: null }
        : { items: frontPage, nextCursor: cursor },
    })
  })
  const shown = (matches: MatchDetail[]) => matches.map(({ counterpart }) => counterpart.name)

  await company.signUp()
  await page.goto(PATH)
  await expect(names(page)).toHaveText(shown(all))
  await expect(filter(page)).toHaveCount(0)
  await expect(more(page)).toHaveCount(0)

  jobs = [mockJob(front.title, 5), support]
  jobs[0]!.id = front.id
  await page.reload()
  await expect(names(page)).toHaveText(shown(all))
  await expect(filter(page).locator('option:not([disabled])')).toHaveText([
    'Todas',
    front.title,
    support.title,
  ])
  await expectCleanLayout(page)

  asked.length = 0
  await filter(page).selectOption({ label: front.title })
  await expect(names(page)).toHaveText(shown(frontPage))
  expect(asked).toEqual([`?jobOfferId=${front.id}`])

  // With the keyboard, so that the focus shows.
  await more(page).press('Enter')
  await expect(names(page)).toHaveText(shown([...frontPage, ...rest]))
  expect(asked).toEqual([`?jobOfferId=${front.id}`, `?jobOfferId=${front.id}&cursor=${cursor}`])
  const firstNew = names(page).nth(frontPage.length)
  await expect(firstNew.getByRole('link')).toBeFocused()
  // Around the link, whose area for a finger reaches the job title, the outline would cross it out.
  await expect(firstNew).toHaveCSS('outline-style', 'solid')
  await expect(firstNew.getByRole('link')).toHaveCSS('outline-style', 'none')
  await expect(more(page)).toHaveCount(0)
  await expectCleanLayout(page)

  await filter(page).selectOption({ label: 'Todas' })
  await expect(names(page)).toHaveText(shown(all))
  expect(asked.at(-1)).toBe('')
})

test('la oferta elegida sigue puesta al volver de una postulación y al recargar', async ({
  page,
  company,
}) => {
  const front = mockJob('Desarrollo web', 5)
  const support = mockJob('Soporte a clientes', 2)
  const chosen = mockMatch('Camila Soto', front)
  const all = [chosen, mockMatch('Diego Pérez', support)]
  const asked: string[] = []
  await page.route(JOBS_REQUEST, (route) => route.fulfill({ json: [front, support] }))
  await page.route(MATCHES_REQUEST, (route) => {
    const url = new URL(route.request().url())
    asked.push(url.search)
    const items = url.searchParams.has('jobOfferId') ? [chosen] : all
    return route.fulfill({ json: { items, nextCursor: null } })
  })
  const application: ApplicationForEmployer = {
    id: chosen.applicationId,
    status: 'MATCH',
    submittedAt: '2026-12-20T15:00:00.000Z',
    decidedAt: '2026-12-21T15:00:00.000Z',
    coverLetter: null,
    resumeFileId: randomUUID(),
    answers: [],
    candidate: {
      id: randomUUID(),
      firstName: 'Camila',
      lastName: 'Soto',
      photoFileId: null,
      profession: null,
      areaOfInterest: null,
      bio: null,
      skills: [],
      city: null,
      region: null,
      country: null,
      experiences: [],
      educations: [],
    },
    jobOffer: chosen.jobOffer,
  }
  await page.route(`**/api/v1/employer/applications/${application.id}`, (route) =>
    route.fulfill({ json: application }),
  )
  const filtered = `${PATH}?oferta=${front.id}`
  const expectFiltered = async () => {
    await expect(page).toHaveURL(filtered)
    await expect(filter(page)).toHaveValue(front.id)
    await expect(names(page)).toHaveText([chosen.counterpart.name])
  }
  const openApplication = async () => {
    await page.getByRole('link', { name: chosen.counterpart.name, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(chosen.counterpart.name)
  }

  await company.signUp()
  await page.goto(PANEL)
  await goToMatches(page)
  await expect(names(page)).toHaveCount(2)
  await filter(page).focus()
  await filter(page).selectOption({ label: front.title })
  await expectFiltered()
  await expect(filter(page)).toBeFocused()

  // Choosing did not add to the history: back leaves Matches.
  await page.goBack()
  await expect(page).toHaveURL(PANEL)
  await page.goForward()
  await expectFiltered()

  await openApplication()
  await page.getByRole('link', { name: 'Volver a Matches' }).click()
  await expectFiltered()

  await openApplication()
  await page.goBack()
  await expectFiltered()

  asked.length = 0
  await page.reload()
  await expectFiltered()
  expect(asked).toEqual([`?jobOfferId=${front.id}`])

  asked.length = 0
  await page.goto(`${PATH}?oferta=cualquiera`)
  await expect(names(page)).toHaveCount(2)
  await expect(filter(page)).toHaveValue('ALL')
  expect(asked).toEqual([''])
})

test('los textos muy largos no se cortan ni se enciman en 320 px y con letra grande', async ({
  page,
  company,
}) => {
  const long = mockJob(
    'Especialista en transformación digital e interoperabilidad de sistemas agroindustriales',
    6,
  )
  const other = mockJob('Otorrinolaringologíaadministrativacomputacionalizada', 2)
  const email =
    'maria.de.los.angeles.fernandez-villavicencio.etcheverry@departamento.cooperativa.example.com'
  const matches = [
    mockMatch('María de los Ángeles Fernández-Villavicencio Etcheverry', long, {
      email,
      phone: '+56 (0) 9 8765 4321 1234 5678',
    }),
    mockMatch('Maximilianoooooooooooooooooooooooo Wolfeschlegelsteinhausenbergerdorff', other, {
      email: `${'a'.repeat(64)}@${'b'.repeat(60)}.example.com`,
      phone: null,
    }),
  ]
  await page.route(JOBS_REQUEST, (route) => route.fulfill({ json: [long, other] }))
  await page.route(MATCHES_REQUEST, (route) =>
    route.fulfill({ json: { items: matches, nextCursor: matches[1]!.id } }),
  )
  await company.signUp()
  await page.setViewportSize({ width: 320, height: 568 })

  for (const textSize of [100, 200]) {
    await setTextSize(page, textSize)
    await page.goto(PATH)
    await expect(names(page)).toHaveCount(2)
    await expect(filter(page)).toBeVisible()
    await expectCleanLayout(page)
    await expectNothingCut(page)
    await expect(page.getByRole('link', { name: email })).toBeVisible()
    // Nothing fixed, like the menu, stays over the end of the list.
    await more(page).click({ trial: true })
    await page.getByRole('article').last().getByRole('link').last().click({ trial: true })
  }
})
