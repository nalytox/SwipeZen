import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import { RESUME_FILE } from '../../pages/candidate/offers'
import {
  applyTo,
  card,
  heading,
  mockApplication,
  noMore,
  offerWithApplicants,
  onCard,
  openDeck,
  openDetail,
  pauseBetweenClicks,
  publishJob,
  simulateReview,
  statusOf,
} from '../../pages/employer/applications'
import { button, expectCleanLayout, requiredJob, test } from '../../pages/employer/jobForm'
import { offerCard, PANEL } from '../../pages/employer/jobsPanel'
import { expectNothingCut } from '../../pages/employer/layout'
import { loginAs, SEED_EMPLOYER } from '../../support/auth'
import { mouseDrag, touchDrag } from '../../support/drag'
import { setTextSize } from '../../support/textSize'

const API_URL = 'http://localhost:3000/api/v1'
const LIST_REQUEST = '**/api/v1/employer/jobs/*/applications**'
const DETAIL_REQUEST = '**/api/v1/employer/applications/*'
const FILE_REQUEST = '**/api/v1/files/*'

// From apps/api/prisma/seed/demo.ts. Matías applied to offer 101 before Antonia did.
const seedId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const FULL_STACK = 'Desarrolladora o desarrollador full stack'
const FIRST = 'Matías Ibáñez'
const SECOND = 'Antonia Núñez'

const deckOf = (jobId: string) => `/empresa/ofertas/${jobId}/postulantes`
const detailOf = (id: string) => `/empresa/postulaciones/${id}`

const panelOf = (page: Page, name: string) =>
  page.getByRole('region', { name: `Detalle de ${name}`, exact: true })
// The last one, because the detail next to the card is a section that has them all.
const section = (page: Page, name: string) =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .last()

async function reviewSeedOffer(page: Page) {
  await openDeck(page, FULL_STACK)
  await expect(page).toHaveURL(deckOf(seedId(101)))
}

async function expectNoDecision(page: Page) {
  await expect(button(page, 'Aceptar')).toHaveCount(0)
  await expect(button(page, 'Rechazar')).toHaveCount(0)
}

// Deciding is final, so this one has people of its own.
test('el mazo muestra primero a quien postuló antes y avanza con botón, flecha y arrastre', async ({
  page,
  isMobile,
  company,
  own,
}) => {
  const drag = (deltaX: number) =>
    isMobile ? touchDrag(card(page), deltaX) : mouseDrag(page, card(page), deltaX)
  const { jobId, title, applicants } = await offerWithApplicants(page, company, own, [
    { firstName: 'Elena', lastName: 'Rojas' },
    { firstName: 'Bruno', lastName: 'Soto' },
    { firstName: 'Irene', lastName: 'Lagos' },
    { firstName: 'Tomás', lastName: 'Vera' },
  ])
  const [first, second, third, fourth] = applicants

  await expect(offerCard(page, title)).toContainText('4 por revisar')
  await openDeck(page, title)
  await expect(page).toHaveURL(deckOf(jobId))
  await expect(onCard(page)).toHaveText(first!.name)
  await expect(card(page)).toContainText('Tapicera')
  await expect(card(page)).toContainText('Curicó, Chile')
  await expectCleanLayout(page)

  await button(page, 'Aceptar').click()
  await expect(onCard(page)).toHaveText(second!.name)
  await page.keyboard.press('ArrowLeft')
  await expect(onCard(page)).toHaveText(third!.name)
  await drag(160)
  await expect(onCard(page)).toHaveText(fourth!.name)
  await drag(-160)
  await expect(noMore(page)).toBeVisible()
  await expectCleanLayout(page)

  await expect
    .poll(() => Promise.all(applicants.map((applicant) => statusOf(page, applicant))))
    .toEqual(['ACCEPTED', 'REJECTED', 'ACCEPTED', 'REJECTED'])
  // The link of the last state is a click of the deck too.
  await pauseBetweenClicks(page)
  await page.getByRole('link', { name: 'Volver a mis ofertas' }).click()
  await expect(page).toHaveURL(PANEL)
  await expect(offerCard(page, title)).toContainText('Activa. 2 aceptadas, 2 rechazadas.')
})

test('quien postula aparece en el mazo y en el detalle, con su carta y su CV, sin su contacto', async ({
  page,
  isMobile,
  company,
  own,
}) => {
  const job = requiredJob()
  const title = job['Título *'] as string
  const letter = 'Restauro sillas hace seis años y quiero aprender a ordenar datos.'
  const answered: Promise<{ url: string; body: string }>[] = []
  page.on('response', (response) => {
    const url = response.url()
    if (!url.includes('/api/v1/employer/') || response.request().method() === 'OPTIONS') return
    answered.push(response.text().then((body) => ({ url, body })))
  })

  const companyEmail = await company.signUp()
  const jobId = await publishJob(page, job)

  await own.signUp({ isReady: true })
  // Asked of the API, to look for the real contact of this person and not one written here.
  const session = await (await page.request.post(`${API_URL}/auth/refresh`)).json()
  const headers = { Authorization: `Bearer ${session.accessToken}` }
  const me = await (await page.request.get(`${API_URL}/candidates/me`, { headers })).json()
  const contact: string[] = [session.user.email, me.phone, me.phone.replaceAll(' ', '')]
  expect(contact[0]).toContain('@example.com')
  expect(contact[1]).toMatch(/^\+56/)
  const expectNoContact = async () => {
    for (const value of contact) await expect(page.locator('body')).not.toContainText(value)
  }
  await applyTo(page, jobId, letter)

  await page.context().clearCookies()
  await loginAs(page, companyEmail)
  await offerCard(page, title)
    .getByRole('link', { name: `Revisar postulantes de ${title}` })
    .click()
  await expect(onCard(page)).toHaveText('Rocío Paredes')
  await expect(card(page)).toContainText('Tapicera')
  await pauseBetweenClicks(page)
  await expectNoContact()
  await expectCleanLayout(page)

  if (isMobile) {
    await page.getByRole('link', { name: 'Ver detalle de Rocío Paredes' }).click()
    await expect(heading(page)).toHaveText('Rocío Paredes')
    await expect(page.getByRole('main')).toContainText(`Postuló a ${title} el `)
  } else {
    await expect(panelOf(page, 'Rocío Paredes')).toContainText('Postuló el ')
  }
  await expect(section(page, 'Su carta')).toContainText(letter)
  await expect(page.getByRole('heading', { name: 'Lo que respondió' })).toHaveCount(0)
  await expect(section(page, 'Su perfil')).toContainText('No agregó una presentación.')
  await expect(section(page, 'Experiencia')).toContainText('No agregó experiencia.')
  await expect(section(page, 'Formación')).toContainText('No agregó formación.')
  await expectNoContact()
  await expectCleanLayout(page)

  const [popup, file] = await Promise.all([
    page.waitForEvent('popup'),
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/files/') && response.request().method() === 'GET',
    ),
    button(page, 'Ver su CV').click(),
  ])
  expect(file.status()).toBe(200)
  expect((await file.body()).equals(RESUME_FILE.buffer)).toBe(true)
  await expect.poll(() => popup.url()).toMatch(/^blob:/)
  await popup.close()

  if (isMobile) {
    await page.getByRole('link', { name: 'Volver a postulantes' }).click()
    await expect(page).toHaveURL(deckOf(jobId))
    await expect(onCard(page)).toHaveText('Rocío Paredes')
  }

  const responses = await Promise.all(answered)
  expect(responses.some(({ url }) => url.includes(`/jobs/${jobId}/applications`))).toBe(true)
  expect(responses.some(({ url }) => url.includes('/employer/applications/'))).toBe(isMobile)
  for (const { url, body } of responses) {
    for (const value of contact) expect(body, url).not.toContain(value)
  }
})

test('el detalle de una postulación pendiente trae todo y deja aceptar o rechazar', async ({
  page,
}) => {
  await loginAs(page, SEED_EMPLOYER)
  await reviewSeedOffer(page)
  await openDetail(page, FIRST, seedId(303))
  await expect(page).toHaveURL(detailOf(seedId(303)))

  const main = page.getByRole('main')
  await expect(main).toContainText('Santiago, Metropolitana, Chile')
  await expect(main).toContainText(`Postuló a ${FULL_STACK} el `)
  const answers = section(page, 'Lo que respondió')
  await expect(answers.getByRole('term')).toHaveText([
    '¿Tienes al menos dos años de experiencia con TypeScript?',
    '¿Puedes ir a la oficina de Rancagua dos días por semana?',
    '¿Has trabajado con PostgreSQL?',
  ])
  await expect(answers.getByRole('definition')).toHaveText(['No', 'Sí', 'Sí'])
  await expect(section(page, 'Su carta')).toContainText('Vengo de mantener sistemas internos')
  const profile = section(page, 'Su perfil')
  await expect(profile).toContainText('Llevo tres años entre soporte y desarrollo interno.')
  await expect(profile).toContainText('Maneja Node.js, SQL, Python.')
  await expect(profile).toContainText('Área de interés: Tecnología y datos')
  await expect(section(page, 'Experiencia')).toContainText('Encargado de sistemas')
  await expect(section(page, 'Experiencia')).toContainText(
    /Ferretería El Perno Azul,\s+abr\.? 2023 – actualidad/,
  )
  await expect(section(page, 'Formación')).toContainText(
    'Técnico de Nivel Superior en Programación',
  )
  await expect(section(page, 'Formación')).toContainText(/Los Boldos,\s+mar\.? 2020 – dic\.? 2022/)
  await expect(button(page, 'Ver su CV')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('candidato2@example.com')
  await expect(page.locator('body')).not.toContainText('+56 9 0000 0002')
  await expectCleanLayout(page)

  for (const name of ['Rechazar', 'Aceptar']) await expect(button(page, name)).toBeEnabled()
})

for (const { state, id, name, line, hasResume } of [
  {
    state: 'aceptada',
    id: 301,
    name: 'Camila Fuentes',
    line: 'Falta que Camila Fuentes confirme',
    hasResume: true,
  },
  { state: 'retirada', id: 306, name: SECOND, line: `${SECOND} se retiró`, hasResume: false },
]) {
  test(`el detalle de una postulación ${state} dice en qué va y no deja decidir`, async ({
    page,
  }) => {
    await loginAs(page, SEED_EMPLOYER)
    await expect(page).toHaveURL(PANEL)
    await page.goto(detailOf(seedId(id)))

    await expect(heading(page)).toHaveText(name)
    await expect(page.getByText(line, { exact: true })).toBeVisible()
    await expect(section(page, 'Su carta')).toBeVisible()
    await expectNoDecision(page)
    await expect(button(page, 'Ver su CV')).toHaveCount(hasResume ? 1 : 0)
    await expectCleanLayout(page)
  })
}

test('otra empresa no encuentra la oferta ni la postulación', async ({ page }) => {
  await loginAs(page, 'empresa2@example.com')
  await expect(page).toHaveURL(PANEL)

  await page.goto(deckOf(seedId(101)))
  await expect(page.getByRole('heading', { name: 'No encontramos esta oferta' })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText(FIRST)
  await expect(button(page, 'Aceptar')).toHaveCount(0)
  await expectCleanLayout(page)

  await page.goto(detailOf(seedId(303)))
  await expect(page.getByRole('heading', { name: 'No encontramos esta postulación' })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText(FIRST)
  await expectNoDecision(page)
  await expectCleanLayout(page)
  await page.getByRole('link', { name: 'Volver a mis ofertas' }).click()
  await expect(page).toHaveURL(PANEL)
})

const SERVER_ERROR = {
  status: 500,
  json: { error: { code: 'INTERNAL', message: 'Algo falló en el servidor.' } },
}

// Holds the first answer, to see what shows meanwhile, then fails twice before letting it through.
async function failTwice(page: Page, request: string) {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(request, async (route) => {
    await held
    await route.fulfill(SERVER_ERROR)
  })
  return {
    release,
    goOffline: async () => {
      await page.unroute(request)
      await page.route(request, (route) => route.abort())
    },
    recover: () => page.unroute(request),
  }
}

for (const { screen, request, path, loading, error, name } of [
  {
    screen: 'el mazo',
    request: LIST_REQUEST,
    path: deckOf(seedId(101)),
    loading: 'Buscando postulantes',
    error: 'No pudimos cargar a tus postulantes',
    name: onCard,
  },
  {
    screen: 'el detalle',
    request: DETAIL_REQUEST,
    path: detailOf(seedId(303)),
    loading: 'Cargando la postulación',
    error: 'No pudimos cargar la postulación',
    name: heading,
  },
]) {
  test(`si la API falla, ${screen} lo dice y "Reintentar" lo trae`, async ({ page }) => {
    await loginAs(page, SEED_EMPLOYER)
    await expect(page).toHaveURL(PANEL)
    const api = await failTwice(page, request)
    await page.goto(path)
    await expect(page.getByRole('status')).toContainText(loading)
    api.release()

    const alert = page.getByRole('alert')
    await expect(alert).toContainText(error)
    await expect(alert).toContainText('Algo falló en el servidor.')
    await expect(page.getByRole('status')).toHaveCount(0)
    await expectCleanLayout(page)

    await api.goOffline()
    await button(page, 'Reintentar').click()
    await expect(alert).toContainText('No pudimos conectar con el servidor.')

    await api.recover()
    await button(page, 'Reintentar').click()
    await expect(name(page)).toHaveText(FIRST)
    await expect(alert).toHaveCount(0)
  })
}

test('si no llega la página siguiente del mazo, lo dice y "Reintentar" la trae', async ({
  page,
}) => {
  let isDown = true
  await page.route(LIST_REQUEST, (route) => {
    if (!new URL(route.request().url()).searchParams.has('cursor')) {
      return route.fulfill({ json: { items: [mockApplication('Primera')], nextCursor: 'next' } })
    }
    if (isDown) return route.fulfill(SERVER_ERROR)
    return route.fulfill({ json: { items: [mockApplication('Segunda')], nextCursor: null } })
  })
  await simulateReview(page)
  await loginAs(page, SEED_EMPLOYER)
  await reviewSeedOffer(page)
  await expect(onCard(page)).toHaveText('Primera Prueba')
  await button(page, 'Aceptar').click()
  await pauseBetweenClicks(page)

  await expect(page.getByRole('alert')).toContainText('No pudimos cargar más postulantes')
  await expect(noMore(page)).toHaveCount(0)
  isDown = false
  await button(page, 'Reintentar').click()
  await expect(onCard(page)).toHaveText('Segunda Prueba')
})

test('si el CV no llega, un aviso lo dice y se puede volver a pedir', async ({ page }) => {
  await loginAs(page, SEED_EMPLOYER)
  await expect(page).toHaveURL(PANEL)
  await page.route(FILE_REQUEST, (route) => route.fulfill(SERVER_ERROR))
  await page.goto(detailOf(seedId(303)))
  await button(page, 'Ver su CV').click()

  await expect(
    page.getByText('No pudimos abrir su CV. Algo falló en el servidor.').first(),
  ).toBeVisible()
  await expect(button(page, 'Ver su CV')).toBeEnabled()
})

const FIRST_NAMES = 'María Fernanda de los Ángeles'
const LAST_NAME = 'Etcheverrigaray-Undurraga'
const LONG_NAME = `${FIRST_NAMES} ${LAST_NAME}`
const LONG_LINK =
  'https://portafolio.example.com/trabajos/sistema-de-reservas-para-hoteles-pequenos'
const LONG_WORD = 'Electroencefalografistamente'.padEnd(60, 'o')

for (const percent of [100, 200]) {
  test(`a 320×568 y con la letra al ${percent} %, el mazo y el detalle no se desbordan ni se cortan`, async ({
    page,
  }) => {
    expect(LONG_WORD).toHaveLength(60)
    await setTextSize(page, percent)
    await page.setViewportSize({ width: 320, height: 568 })
    const long = mockApplication(
      FIRST_NAMES,
      {
        coverLetter: `Mi portafolio está en ${LONG_LINK} y lo actualizo cada mes.`,
        answers: [
          { questionId: randomUUID(), questionText: `¿Conoces la ${LONG_WORD}?`, answer: true },
        ],
      },
      LAST_NAME,
    )
    let current = long
    await page.route(LIST_REQUEST, (route) =>
      route.fulfill({ json: { items: [current], nextCursor: null } }),
    )
    await page.route(DETAIL_REQUEST, (route) => route.fulfill({ json: current }))
    await simulateReview(page)
    const check = async () => {
      await expectCleanLayout(page)
      await expectNothingCut(page)
    }

    await loginAs(page, SEED_EMPLOYER)
    await expect(page).toHaveURL(PANEL)
    await page.goto(deckOf(seedId(101)))
    await expect(onCard(page)).toHaveText(LONG_NAME)
    await expect(button(page, 'Aceptar')).toBeVisible()
    await pauseBetweenClicks(page)
    await check()
    // The card clamps its title at four lines, which would cut a name downwards. Counted on the
    // text, since the height of the heading is off by the tails of its letters.
    const lines = await onCard(page)
      .locator('span')
      .evaluate((el) => el.getClientRects().length)
    expect(lines).toBeLessThanOrEqual(4)
    await button(page, 'Aceptar').click()
    await expect(noMore(page)).toBeVisible()
    await check()

    await page.goto(detailOf(long.id))
    await expect(heading(page)).toHaveText(LONG_NAME)
    await expect(section(page, 'Su carta')).toContainText(LONG_LINK)
    await expect(section(page, 'Lo que respondió')).toContainText(LONG_WORD)
    await check()

    current = { ...long, status: 'ACCEPTED' }
    await page.reload()
    await expect(page.getByText(`Falta que ${LONG_NAME} confirme`)).toBeVisible()
    await check()
  })
}

test('en escritorio el detalle va al lado, no empuja la tarjeta y sigue a quien está en ella', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'En el teléfono el detalle es otra pantalla')
  const long = mockApplication(
    FIRST_NAMES,
    {
      coverLetter: `Mi portafolio está en ${LONG_LINK}. `.repeat(40),
      answers: [
        { questionId: randomUUID(), questionText: `¿Conoces la ${LONG_WORD}?`, answer: true },
      ],
    },
    LAST_NAME,
  )
  const second = mockApplication('Segunda', {
    coverLetter: 'La carta de la segunda. '.repeat(160),
  })
  await page.route(LIST_REQUEST, (route) =>
    route.fulfill({ json: { items: [long, second], nextCursor: null } }),
  )
  await simulateReview(page)
  await loginAs(page, SEED_EMPLOYER)
  await reviewSeedOffer(page)

  // Last, a laptop: the card does not reach its full height, and a long detail could stretch it.
  for (const [width, height] of [
    [1280, 800],
    [1024, 800],
    [1366, 650],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect(panelOf(page, LONG_NAME)).toContainText(LONG_LINK)
    await expect(panelOf(page, LONG_NAME)).toContainText(LONG_WORD)
    await expect(page.getByRole('link', { name: /^Ver detalle/ })).toHaveCount(0)
    for (const name of ['Rechazar', 'Aceptar']) {
      const box = (await button(page, name).boundingBox())!
      expect(box.y + box.height, `${name} a ${width} × ${height}`).toBeLessThanOrEqual(height)
    }
    await expectCleanLayout(page)
    await expectNothingCut(page)
  }

  // The buttons are still in view after reading on: the next person must not show up half read.
  await page.mouse.move(1100, 400)
  await page.mouse.wheel(0, 250)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  await button(page, 'Aceptar').click()
  await expect(onCard(page)).toHaveText('Segunda Prueba')
  await expect(onCard(page)).toBeInViewport()
  await expect(panelOf(page, 'Segunda Prueba')).toContainText('La carta de la segunda.')
  await expect(panelOf(page, LONG_NAME)).toHaveCount(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})
