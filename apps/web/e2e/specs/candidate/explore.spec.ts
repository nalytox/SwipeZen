import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow, menu } from '../../support/auth'
import { decide, letCardSettle } from '../../support/deck'
import { mouseDrag, pinchOpen, touchDrag } from '../../support/drag'
import {
  COMPANY,
  OWN_DECK,
  OWN_FILTERS,
  sectionsOf,
  test,
  type CreatedOffer,
} from '../../pages/candidate/offers'

const SWIPE = '**/api/v1/feed/jobs/*/swipe'
const FEED = /\/api\/v1\/feed\/jobs(\?|$)/

function topCard(page: Page) {
  return page.getByRole('group', { name: 'Ofertas: tarjeta actual' })
}

async function expectTopCard(page: Page, title: string) {
  await expect(topCard(page).getByRole('heading')).toHaveText(title)
}

function decision(page: Page, name: 'Me interesa' | 'Descartar') {
  return page.getByRole('button', { name, exact: true })
}

function filtersLink(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true })
}

function filtersPanel(page: Page) {
  return page.getByRole('region', { name: 'Filtros' })
}

function offerPanel(page: Page) {
  return page.getByRole('region', { name: 'Detalle de la oferta' })
}

// Waits for the API: reloading right after a decision could cut it on its way.
async function decideAndSave(page: Page, act: () => Promise<void>) {
  const saved = page.waitForResponse(SWIPE)
  await act()
  expect((await saved).status()).toBe(204)
}

// The answer waits for the returned function, so the card is gone by then: while it leaves, the deck
// ignores a second press, and a test is fast enough to do it.
async function holdThenAbort(page: Page) {
  let cut = () => {}
  const held = new Promise<void>((resolve) => (cut = resolve))
  await page.route(SWIPE, async (route) => {
    await held
    await route.abort()
  })
  return () => cut()
}

// Only the phone has a link to the detail; on a desktop it is next to the card.
async function openDetail(page: Page, { id, title }: CreatedOffer, isMobile: boolean) {
  if (isMobile) await page.getByRole('link', { name: `Ver detalle de ${title}` }).click()
  else await page.goto(`/candidato/ofertas/${id}${new URL(page.url()).search}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
}

test('lo decidido con botones o arrastrando no vuelve al recargar', async ({
  page,
  isMobile,
  own,
}) => {
  await own.createOffers(
    ['Tapicera', 'Barnizador', 'Vendedora de tienda', 'Profesor de taller'].map((title) => ({
      title,
    })),
  )
  await own.signUp()
  await page.goto(OWN_DECK)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ofertas para ti')
  await expectTopCard(page, 'Tapicera')
  await expect(topCard(page)).toContainText(COMPANY.name)
  await expect(decision(page, 'Me interesa')).toBeInViewport({ ratio: 1 })
  await expect(decision(page, 'Descartar')).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)

  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expectTopCard(page, 'Barnizador')
  await decideAndSave(page, () => decide(page, 'Me interesa'))
  await expectTopCard(page, 'Vendedora de tienda')
  await decideAndSave(page, () =>
    isMobile ? touchDrag(topCard(page), 160) : mouseDrag(page, topCard(page), 160),
  )
  await expectTopCard(page, 'Profesor de taller')

  await page.reload()
  await expectTopCard(page, 'Profesor de taller')
  await decideAndSave(page, () => mouseDrag(page, topCard(page), -160))
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
})

test('ampliar la tarjeta con dos dedos, o moverla ampliada, no decide la oferta', async ({
  page,
  isMobile,
  own,
}) => {
  test.skip(!isMobile, 'Es un gesto del teléfono')
  await own.createOffers([{ title: 'Tapicera' }, { title: 'Barnizador' }])
  await own.signUp()
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  await letCardSettle(page)
  const decisions: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/swipe')) decisions.push(request.url())
  })
  const scale = () => page.evaluate(() => window.visualViewport!.scale)
  const left = () => page.evaluate(() => window.visualViewport!.offsetLeft)

  await pinchOpen(topCard(page), 120)
  await expect.poll(scale).toBeGreaterThan(1.5)
  const before = await left()
  await touchDrag(topCard(page), -120)
  await expect.poll(left).toBeGreaterThan(before)
  await expectTopCard(page, 'Tapicera')
  expect(decisions).toEqual([])
})

test('filtra por modalidad, área y sueldo, y los filtros se conservan', async ({
  page,
  isMobile,
  own,
}) => {
  const tech = 'Tecnología y datos'
  const offers = await own.createOffers([
    { title: 'Analista de datos', modality: 'HYBRID', category: tech, salaryMax: 120_000 },
    { title: 'Enfermera de urgencia', modality: 'ONSITE', category: 'Salud', salaryMax: 130_000 },
    { title: 'Programador de pagos', modality: 'REMOTE', category: tech },
    { title: 'Kinesióloga', modality: 'HYBRID', category: 'Salud' },
    { title: 'Soporte remoto', modality: 'REMOTE', category: tech, salaryMax: 60_000 },
    {
      title: 'Soporte en pesos',
      modality: 'REMOTE',
      category: tech,
      salaryMax: 900_000,
      salaryCurrency: 'CLP',
    },
    { title: 'Sin sueldo a la vista', modality: 'REMOTE', category: tech, salaryMax: null },
  ])
  await own.signUp({ comunaCode: '06101' })
  await page.goto('/candidato')
  await filtersLink(page, 'Filtros').click()

  const panel = filtersPanel(page)
  const apply = (name: string) => panel.getByRole('button', { name, exact: true })
  await panel.getByLabel('Moneda').selectOption('USD')
  await panel.getByLabel('Sueldo desde').fill('90.000')
  await expect(apply('Ver 4 ofertas')).toBeEnabled()
  await panel.getByRole('button', { name: 'Híbrido' }).click()
  await expect(panel.getByText('Solo híbrido')).toBeVisible()
  await expect(apply('Ver 2 ofertas')).toBeEnabled()
  await panel.getByRole('button', { name: 'Remoto' }).click()
  await expect(panel.getByText('Híbrido o remoto')).toBeVisible()
  await expect(apply('Ver 3 ofertas')).toBeEnabled()
  await panel.getByLabel('Sueldo desde').fill('100.000')
  await expect(apply('Ver 1 oferta')).toBeEnabled()
  await panel.getByLabel('Sueldo desde').fill('90.000')
  await expect(apply('Ver 3 ofertas')).toBeEnabled()
  await panel.getByLabel('Área').selectOption(tech)
  await expect(apply('Ver 2 ofertas')).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
  await apply('Ver 2 ofertas').click()

  await expect(panel).toHaveCount(0)
  await expect(filtersLink(page, '3 filtros')).toBeVisible()
  await expectTopCard(page, 'Analista de datos')

  await page.reload()
  await expect(filtersLink(page, '3 filtros')).toBeVisible()
  await expectTopCard(page, 'Analista de datos')

  await openDetail(page, offers[0]!, isMobile)
  await page.getByRole('link', { name: 'Volver a explorar' }).click()
  await expect(filtersLink(page, '3 filtros')).toBeVisible()
  await expectTopCard(page, 'Analista de datos')
  await openDetail(page, offers[0]!, isMobile)
  await page.goBack()
  await expect(filtersLink(page, '3 filtros')).toBeVisible()

  // Going through all of them shows that none of the others got in.
  await expectTopCard(page, 'Analista de datos')
  await decideAndSave(page, () => decide(page, 'Me interesa'))
  await expectTopCard(page, 'Programador de pagos')
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()
})

test('Atrás cierra los filtros con lo elegido puesto, y otro Atrás sale de Explorar', async ({
  page,
  own,
}) => {
  await own.createOffers([
    { title: 'Tapicera', modality: 'HYBRID' },
    { title: 'Barnizador', modality: 'REMOTE' },
  ])
  await own.signUp()
  await page.goto('/candidato/matches')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Matches')
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')

  await filtersLink(page, '1 filtro').click()
  await filtersPanel(page).getByRole('button', { name: 'Remoto' }).click()
  await expect(filtersPanel(page).getByRole('button', { name: 'Ver 1 oferta' })).toBeEnabled()
  await page.goBack()

  await expect(filtersPanel(page)).toHaveCount(0)
  await expect(page).toHaveURL(`/candidato?modalidad=remoto&${OWN_FILTERS}`)
  await expect(filtersLink(page, '2 filtros')).toBeFocused()
  await expect(filtersLink(page, '2 filtros')).toBeInViewport({ ratio: 1 })
  await expectTopCard(page, 'Barnizador')

  await page.goForward()
  await expect(filtersPanel(page).getByText('Solo remoto')).toBeVisible()
  await filtersPanel(page).getByRole('button', { name: 'Ver 1 oferta' }).click()
  await expect(filtersPanel(page)).toHaveCount(0)
  await expect(filtersLink(page, '2 filtros')).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL('/candidato/matches')
})

test('sin resultados, «Quitar filtros» recupera todas las ofertas', async ({ page, own }) => {
  const offers = await own.createOffers([
    { title: 'Tapicera', category: 'Otra' },
    { title: 'Vendedora de tienda', category: 'Comercio y ventas' },
  ])
  await own.signUp()
  await page.goto(OWN_DECK)
  await filtersLink(page, '1 filtro').click()
  await filtersPanel(page).getByLabel('Área').selectOption('Construcción')
  await expect(
    filtersPanel(page).getByRole('button', { name: 'Ninguna oferta con estos filtros' }),
  ).toBeDisabled()

  await page.goto(`${OWN_DECK}&area=Construcción`)
  await expect(filtersPanel(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.getByRole('link', { name: 'Cambiar filtros' }).click()
  await expect(filtersPanel(page).getByLabel('Área')).toHaveValue('Construcción')
  await page.goBack()

  const unfiltered = page.waitForResponse((response) => /\/feed\/jobs$/.test(response.url()))
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  const { items } = (await (await unfiltered).json()) as { items: CreatedOffer[] }
  expect(items.map(({ id }) => id)).toEqual(expect.arrayContaining(offers.map(({ id }) => id)))
  await expect(page).toHaveURL('/candidato')
  await expect(filtersLink(page, 'Filtros')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expectTopCard(page, items[0]!.title)
})

test('el detalle muestra todo, y decidir ahí abre el asistente o vuelve a Explorar', async ({
  page,
  isMobile,
  own,
}) => {
  const [first, second] = await own.createOffers([
    {
      title: 'Restauradora de muebles',
      benefits: 'Almuerzo y herramientas.',
      questions: ['¿Tienes experiencia con madera nativa?', '¿Puedes viajar?'],
    },
    { title: 'Barnizador' },
    { title: 'Tapicera' },
  ])
  await own.signUp({ isReady: true })
  await page.goto(OWN_DECK)
  await expectTopCard(page, first!.title)
  await openDetail(page, first!, isMobile)

  const main = page.getByRole('main')
  await expect(main).toContainText('Híbrido en Curicó')
  await expect(main).toContainText('Contrato indefinido')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Qué harás',
    'Qué piden',
    'A quién buscan',
    'Qué ofrecen',
    'Te van a preguntar',
    `Sobre ${COMPANY.name}`,
  ])
  for (const text of Object.values(sectionsOf(first!.title))) await expect(main).toContainText(text)
  await expect(main).toContainText('Almuerzo y herramientas.')
  await expect(main.getByRole('listitem')).toHaveText([
    '¿Tienes experiencia con madera nativa?',
    '¿Puedes viajar?',
  ])
  await expect(main).toContainText(COMPANY.description)
  await expectNoHorizontalOverflow(page)

  await decideAndSave(page, () => decide(page, 'Me interesa'))
  await expect(page).toHaveURL(`/candidato/ofertas/${first!.id}/postular?${OWN_FILTERS}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dos preguntas')

  // Not to the detail, which is already decided.
  await page.goBack()
  await expect(page).toHaveURL(OWN_DECK)
  await expectTopCard(page, second!.title)

  await openDetail(page, second!, isMobile)
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expect(page).toHaveURL(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  await page.reload()
  await expectTopCard(page, 'Tapicera')
})

test('sin perfil, decidir lleva a completarlo y la oferta sigue ahí', async ({ page, own }) => {
  await own.createOffers([{ title: 'Tapicera' }, { title: 'Barnizador' }])
  await own.signUp({ withProfile: false })
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')

  await decide(page, 'Me interesa')
  await expect(page.getByText('Completa tu perfil para empezar a decidir.')).toBeVisible()
  await expect(page).toHaveURL('/candidato/perfil')
  await page.getByLabel('Nombre *').fill('Rocío')
  await page.getByLabel('Apellido *').fill('Paredes')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('Guardamos tu perfil.')).toBeVisible()

  await menu(page, 'Candidato').getByRole('link', { name: 'Explorar' }).click()
  await expect(page).toHaveURL('/candidato')
  await expect(topCard(page)).toBeVisible()
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  await decideAndSave(page, () => decide(page, 'Me interesa'))
  await page.reload()
  await expectTopCard(page, 'Barnizador')
})

test('con la red cortada la tarjeta vuelve con un aviso, y reintentar la guarda', async ({
  page,
  isMobile,
  own,
}) => {
  const [first] = await own.createOffers([{ title: 'Tapicera' }, { title: 'Barnizador' }])
  await own.signUp()
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  const notice = (title: string) =>
    page.getByText(`No sabemos si se guardó tu decisión sobre «${title}».`)

  let cut = await holdThenAbort(page)
  await decide(page, 'Me interesa')
  await expectTopCard(page, 'Barnizador')
  cut()
  await expect(notice('Tapicera')).toBeVisible()
  // Behind the one in view, not on top of it.
  await expectTopCard(page, 'Barnizador')

  await page.unroute(SWIPE)
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expectTopCard(page, 'Tapicera')
  await expect(topCard(page)).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  await expect(topCard(page)).toBeInViewport()

  // The next notice says the same, so this one has to be gone to tell them apart.
  await expect(notice('Tapicera')).toHaveCount(0)

  // The last one leaves the deck empty for a moment, and still has to come back.
  cut = await holdThenAbort(page)
  await decide(page, 'Descartar')
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()
  cut()
  await expect(notice('Tapicera')).toBeVisible()
  await expectTopCard(page, 'Tapicera')

  await letCardSettle(page)
  await openDetail(page, first!, isMobile)
  await expect(notice('Tapicera')).toHaveCount(0)
  await decide(page, 'Descartar')
  await expect(notice('Tapicera')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tapicera')
  await expect(decision(page, 'Descartar')).toBeFocused()

  await page.unroute(SWIPE)
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expect(page).toHaveURL(OWN_DECK)
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
})

test('si las ofertas no cargan, avisa y «Reintentar» las trae', async ({ page, own }) => {
  await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(FEED, async (route) => {
    await held
    await route.abort()
  })
  await page.goto(OWN_DECK)
  await expect(page.getByText('Buscando ofertas')).toBeAttached()
  release()

  await expect(page.getByRole('alert')).toContainText('No pudimos cargar las ofertas')
  await expectNoHorizontalOverflow(page)
  await page.unroute(FEED)
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expectTopCard(page, 'Tapicera')
})

test('con más de dos páginas pasa por todas, en orden y sin repetir', async ({ page, own }) => {
  const titles = Array.from({ length: 23 }, (_, index) => `Ayudante de taller ${index + 1}`)
  await own.createOffers(titles.map((title) => ({ title })))
  await own.signUp()
  let pages = 0
  page.on('request', (request) => {
    if (request.method() === 'GET' && FEED.test(request.url())) pages++
  })
  await page.goto(OWN_DECK)

  for (const title of titles) {
    await expectTopCard(page, title)
    await decideAndSave(page, () => decide(page, 'Descartar'))
  }
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()
  expect(pages).toBe(3)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
})

test('con el teclado se decide y se abren y cierran los filtros sin perder el foco', async ({
  page,
  own,
}) => {
  await own.createOffers([
    { title: 'Tapicera', modality: 'HYBRID' },
    { title: 'Barnizador', modality: 'REMOTE' },
    { title: 'Vendedora de tienda', modality: 'HYBRID' },
  ])
  await own.signUp({ comunaCode: '06101' })
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')

  // Without the level: Playwright takes it from the tag, and not from its aria-level.
  const title = page.getByRole('heading', { name: 'Filtros' })
  await filtersLink(page, '1 filtro').focus()
  await page.keyboard.press('Enter')
  await expect(title).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Limpiar' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Presencial' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Híbrido' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: 'Híbrido' })).toBeFocused()

  const apply = page.getByRole('button', { name: 'Ver 2 ofertas' })
  await expect(apply).toBeVisible()
  await expect(page.getByRole('button', { name: 'Más cerca' })).not.toHaveAttribute('aria-disabled')
  for (let i = 0; i < 16; i++) await page.keyboard.press('Tab')
  await expect(apply).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(filtersLink(page, '2 filtros')).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(title).toBeFocused()
  await page.goBack()
  await expect(filtersLink(page, '2 filtros')).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(topCard(page)).toBeFocused()
  const directions: unknown[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/swipe') && request.method() === 'POST') {
      directions.push(request.postDataJSON())
    }
  })
  await decideAndSave(page, () => page.keyboard.press('ArrowLeft'))
  await expectTopCard(page, 'Vendedora de tienda')
  await expect(topCard(page)).toBeFocused()
  await decideAndSave(page, () => page.keyboard.press('ArrowRight'))
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()
  expect(directions).toEqual([{ direction: 'LEFT' }, { direction: 'RIGHT' }])
})

test('en escritorio el detalle sigue a la tarjeta y los filtros la cambian al momento', async ({
  page,
  isMobile,
  own,
}) => {
  test.skip(isMobile, 'En el teléfono el detalle y los filtros ocupan la pantalla')
  await own.createOffers([
    { title: 'Tapicera', modality: 'HYBRID' },
    { title: 'Barnizador', modality: 'REMOTE' },
    { title: 'Vendedora de tienda', modality: 'HYBRID' },
    { title: 'Profesor de taller', modality: 'REMOTE' },
  ])
  await own.signUp()
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  await expect(offerPanel(page)).toContainText(sectionsOf('Tapicera').responsibilities)
  const card = (await topCard(page).boundingBox())!
  expect((await offerPanel(page).boundingBox())!.x).toBeGreaterThan(card.x + card.width)

  await decideAndSave(page, () => decide(page, 'Me interesa'))
  await expectTopCard(page, 'Barnizador')
  await expect(offerPanel(page)).toContainText(sectionsOf('Barnizador').responsibilities)
  await expect(offerPanel(page)).not.toContainText('Tapicera')

  await filtersLink(page, '1 filtro').click()
  await expect(offerPanel(page)).toHaveCount(0)
  await expectTopCard(page, 'Barnizador')
  const panel = filtersPanel(page)
  await panel.getByRole('button', { name: 'Híbrido' }).click()
  await expectTopCard(page, 'Vendedora de tienda')
  await expect(page).toHaveURL(`/candidato?modalidad=hibrido&${OWN_FILTERS}&filtros=1`)
  await panel.getByRole('button', { name: 'Híbrido' }).click()
  await panel.getByRole('button', { name: 'Remoto' }).click()
  await expectTopCard(page, 'Barnizador')
  await expect(panel.getByRole('button', { name: 'Ver 2 ofertas' })).toBeVisible()
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expectTopCard(page, 'Profesor de taller')
  await panel.getByRole('button', { name: 'Ver 1 oferta' }).click()

  await expect(panel).toHaveCount(0)
  await expect(offerPanel(page)).toContainText(sectionsOf('Profesor de taller').responsibilities)
  await expectNoHorizontalOverflow(page)
})

test('en un portátil los botones quedan a la vista y no se mueven al llegar el detalle', async ({
  page,
  isMobile,
  own,
}) => {
  test.skip(isMobile, 'En el teléfono el detalle y los filtros ocupan la pantalla')
  await page.setViewportSize({ width: 1366, height: 650 })
  const [first] = await own.createOffers([
    { title: 'Tapicera', benefits: 'Colación, movilización y seguro de salud. '.repeat(40) },
  ])
  await own.signUp()
  let arrive = () => {}
  const held = new Promise<void>((resolve) => (arrive = resolve))
  await page.route(`**/api/v1/jobs/${first!.id}`, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(OWN_DECK)
  await expectTopCard(page, 'Tapicera')
  const button = decision(page, 'Me interesa')
  await expect(button).toBeInViewport({ ratio: 1 })
  const place = await button.boundingBox()

  arrive()
  await expect(offerPanel(page)).toContainText('Colación')
  expect(await button.boundingBox()).toEqual(place)

  await filtersLink(page, '1 filtro').click()
  await expect(filtersPanel(page)).toBeVisible()
  expect(await button.boundingBox()).toEqual(place)
  // What sticks out below the screen can still be reached.
  await filtersPanel(page).getByRole('button', { name: /^Ver/ }).scrollIntoViewIfNeeded()
  await expect(filtersPanel(page).getByRole('button', { name: /^Ver/ })).toBeInViewport({
    ratio: 1,
  })
})

test('en un computador angosto los botones de Modalidad no tapan los de Distancia', async ({
  page,
  isMobile,
  own,
}) => {
  test.skip(isMobile, 'En el teléfono van uno debajo del otro')
  await own.signUp()
  await page.goto(`${OWN_DECK}&filtros=1`)
  const modality = filtersPanel(page).getByRole('group', { name: 'Modalidad' })
  const last = modality.getByRole('button').last()
  // Around the width where the two halves go side by side.
  for (const width of [1160, 1176, 1180, 1192, 1210, 1223, 1224, 1240]) {
    await page.setViewportSize({ width, height: 820 })
    await expect
      .poll(async () => {
        const [half, button] = await Promise.all([modality.boundingBox(), last.boundingBox()])
        return Math.round(button!.x + button!.width - half!.x - half!.width)
      }, `a ${width} px`)
      .toBe(0)
  }
})

test('en escritorio, una decisión que falla después de cambiar un filtro avisa y la oferta vuelve', async ({
  page,
  isMobile,
  own,
}) => {
  test.skip(isMobile, 'En el teléfono los filtros tapan la tarjeta')
  await own.createOffers([
    { title: 'Tapicera', modality: 'HYBRID' },
    { title: 'Barnizador', modality: 'REMOTE' },
    { title: 'Vendedora de tienda', modality: 'HYBRID' },
  ])
  await own.signUp()
  await page.goto(`${OWN_DECK}&filtros=1`)
  await expectTopCard(page, 'Tapicera')

  const cut = await holdThenAbort(page)
  await decide(page, 'Descartar')
  await expectTopCard(page, 'Barnizador')
  // The API does not know about the decision yet, so the new list still brings the offer.
  const filtered = page.waitForResponse((response) => FEED.test(response.url()))
  await filtersPanel(page).getByRole('button', { name: 'Híbrido' }).click()
  const { items } = (await (await filtered).json()) as { items: CreatedOffer[] }
  expect(items.map(({ title }) => title)).toEqual(['Tapicera', 'Vendedora de tienda'])
  await expectTopCard(page, 'Vendedora de tienda')

  cut()
  await expect(
    page.getByText(
      'No sabemos si se guardó tu decisión sobre «Tapicera». Si vuelve a aparecer, decide de nuevo.',
    ),
  ).toBeVisible()
  await expectTopCard(page, 'Vendedora de tienda')
  await expect(filtersPanel(page).getByRole('button', { name: 'Ver 2 ofertas' })).toBeVisible()

  await page.unroute(SWIPE)
  await decideAndSave(page, () => decide(page, 'Descartar'))
  await expectTopCard(page, 'Tapicera')
  await page.reload()
  await expectTopCard(page, 'Tapicera')
})

test('al recargar con los filtros abiertos, su título tiene el foco sin contorno', async ({
  page,
  own,
}) => {
  await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp()
  await page.goto(`${OWN_DECK}&filtros=1`)
  const title = page.getByRole('heading', { name: 'Filtros' })
  await expect(title).toBeFocused()
  await page.reload()
  await expect(title).toBeFocused()
  await expect(title).toHaveCSS('outline-style', 'none')
})
