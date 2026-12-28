import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import { loginAs, menu, SEED_EMPLOYER } from '../../support/auth'
import { setTextSize } from '../../support/textSize'
import {
  button,
  EDIT_JOB,
  expectCleanLayout,
  expectStatus,
  NEW_JOB,
  requiredJob,
  test,
  writeJob,
} from '../../pages/employer/jobForm'
import { JOBS_REQUEST, offerCard, PANEL } from '../../pages/employer/jobsPanel'

const APPLICANT_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'MATCH'] as const

function mockJob(title: string, status: string, pending = 0, others = 0) {
  const counts = Object.fromEntries(APPLICANT_STATUSES.map((key) => [key, others]))
  return { id: randomUUID(), title, status, counts: { ...counts, PENDING: pending } }
}

async function answerWith(page: Page, jobs: unknown[]) {
  await page.route(JOBS_REQUEST, (route) => route.fulfill({ json: jobs }))
}

const titleOf = (page: Page) => page.getByRole('heading', { level: 1 })
const offerTitles = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 })

test('una empresa nueva crea su primera oferta, la publica y el panel lo refleja', async ({
  page,
  company,
}) => {
  const job = requiredJob()
  const title = job['Título *'] as string
  const goToPanel = () => menu(page, 'Empresa').getByRole('link', { name: 'Ofertas' }).click()

  await company.signUp()
  await page.goto(PANEL)
  await expect(page.getByRole('heading', { name: 'Aún no tienes ofertas' })).toBeVisible()
  await expect(page.getByText('Cuando publiques una, verás aquí quién postula.')).toBeVisible()
  await expect(page.getByText('Datos de ejemplo')).toHaveCount(0)
  await expectCleanLayout(page)

  await page.getByRole('link', { name: 'Crear la primera' }).click()
  await expect(page).toHaveURL(NEW_JOB)
  await writeJob(page, job)
  await button(page, 'Borrador').click()
  await expect(page).toHaveURL(EDIT_JOB)

  await goToPanel()
  await expect(offerCard(page, title)).toContainText('Borrador, sin publicar.')
  await expectCleanLayout(page)

  await offerCard(page, title).getByRole('link', { name: title }).click()
  await expect(page).toHaveURL(EDIT_JOB)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')

  await goToPanel()
  await expect(offerCard(page, title)).toContainText('Activa, sin postulaciones.')
  await expect(page.getByRole('link', { name: /Revisar postulantes/ })).toHaveCount(0)

  // With nobody to review, the whole block opens the offer and not only its title.
  const box = (await offerCard(page, title).boundingBox())!
  await page.mouse.click(box.x + box.width - 12, box.y + box.height - 12)
  await expect(page).toHaveURL(EDIT_JOB)
})

// From apps/api/prisma/seed/demo.ts. Offer 101 has the applications 303 and 305, both PENDING; 102
// has 301 ACCEPTED and 306 WITHDRAWN; 202 has 302 MATCH and 304 REJECTED; the rest have none.
const SEEDED = [
  {
    email: SEED_EMPLOYER,
    offers: [
      { title: 'Desarrolladora o desarrollador full stack', line: 'Activa.', pending: 2 },
      {
        title: 'Desarrolladora o desarrollador frontend',
        line: 'Pausada. 1 aceptada, 1 retirada.',
        pending: 0,
      },
      { title: 'Analista de calidad de software', line: 'Borrador, sin publicar.', pending: 0 },
    ],
  },
  {
    email: 'empresa2@example.com',
    offers: [
      {
        title: 'Supervisora o supervisor de bodega',
        line: 'Activa, sin postulaciones.',
        pending: 0,
      },
      { title: 'Analista de sistemas', line: 'Pausada. 1 rechazada, 1 Match.', pending: 0 },
      {
        title: 'Ejecutiva o ejecutivo de atención a clientes',
        line: 'Borrador, sin publicar.',
        pending: 0,
      },
    ],
  },
]

for (const { email, offers } of SEEDED) {
  test(`los contadores de ${email} calzan con el seed`, async ({ page }) => {
    await loginAs(page, email)

    for (const { title, line, pending } of offers) {
      const card = offerCard(page, title)
      await expect(card.getByText(line, { exact: true })).toBeVisible()
      await expect(card.getByRole('link', { name: /Revisar postulantes/ })).toHaveCount(
        pending > 0 ? 1 : 0,
      )
      if (pending > 0) await expect(card).toContainText(`${pending} por revisar`)
      else await expect(card).not.toContainText('por revisar')
    }
    await expect(page.getByLabel('Mostrar')).toHaveCount(0)
    await expectCleanLayout(page)
  })
}

test('cuando alguien postula, el panel la cuenta como por revisar', async ({
  page,
  company,
  own,
}) => {
  const job = requiredJob()
  const title = job['Título *'] as string
  const email = await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  const id = new URL(page.url()).pathname.split('/').at(-2)!

  await own.signUp({ isReady: true })
  await page.goto(`/candidato/ofertas/${id}/postular`)
  await expect(titleOf(page)).toHaveText('Sin preguntas')
  for (const next of [
    'Revisa tus respuestas',
    'Carta de interés',
    'Resumen',
    'Confirma tu postulación',
  ]) {
    await button(page, 'Siguiente').click()
    await expect(titleOf(page)).toHaveText(next)
  }
  await button(page, 'Confirmar postulación').click()
  await expect(titleOf(page)).toHaveText('Postulación enviada')

  await page.context().clearCookies()
  await loginAs(page, email)
  const card = offerCard(page, title)
  await expect(card).toContainText('1 por revisar')
  await expect(card.getByText('Activa.', { exact: true })).toBeVisible()
  await expectCleanLayout(page)
  const review = card.getByRole('link', { name: `Revisar postulantes de ${title}` })
  await expect(review).toHaveAttribute('href', `/empresa/ofertas/${id}/postulantes`)

  // The whole upper half opens the offer, and the button does not.
  const count = (await card.getByText('por revisar').boundingBox())!
  await page.mouse.click(count.x + 8, count.y + 8)
  await expect(page).toHaveURL(`/empresa/ofertas/${id}/editar`)
  await page.goBack()
  await review.click()
  await expect(page).toHaveURL(`/empresa/ofertas/${id}/postulantes`)
})

test('muestra la carga, el error si la API falla, y reintentar trae las ofertas', async ({
  page,
}) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(JOBS_REQUEST, async (route) => {
    await held
    await route.fulfill({
      status: 500,
      json: { error: { code: 'INTERNAL', message: 'Algo falló en el servidor.' } },
    })
  })
  await loginAs(page, SEED_EMPLOYER)
  await expect(page.getByRole('status')).toContainText('Buscando tus ofertas')
  await expect(page.getByRole('heading', { name: 'Aún no tienes ofertas' })).toHaveCount(0)
  release()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('No pudimos cargar tus ofertas')
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(offerTitles(page).filter({ hasText: 'full stack' })).toHaveCount(0)
  await expectCleanLayout(page)

  // Without a connection, and not only with an error of the server.
  await page.unroute(JOBS_REQUEST)
  await page.route(JOBS_REQUEST, (route) => route.abort())
  await button(page, 'Reintentar').click()
  await expect(alert).toContainText('No pudimos conectar con el servidor.')

  await page.unroute(JOBS_REQUEST)
  await button(page, 'Reintentar').focus()
  await page.keyboard.press('Enter')
  await expect(offerCard(page, SEEDED[0]!.offers[0]!.title)).toContainText('2 por revisar')
  await expect(alert).toHaveCount(0)
  await expect(titleOf(page)).toBeFocused()
})

test('con siete ofertas en dos estados o más aparece "Mostrar" y filtra', async ({ page }) => {
  const active = [1, 2, 3, 4].map((n) => mockJob(`Activa ${n}`, 'ACTIVE', n === 1 ? 3 : 0))
  const paused = [1, 2].map((n) => mockJob(`Pausada ${n}`, 'PAUSED', n === 1 ? 1 : 0))
  const draft = mockJob('Borrador 1', 'DRAFT')
  let jobs: unknown[] = [...active, ...paused]
  let requests = 0
  await page.route(JOBS_REQUEST, (route) => {
    requests++
    return route.fulfill({ json: jobs })
  })
  const list = page.getByLabel('Mostrar')

  await loginAs(page, SEED_EMPLOYER)
  await expect(offerTitles(page)).toHaveCount(6)
  await expect(list).toHaveCount(0)

  jobs = [1, 2, 3, 4, 5, 6, 7].map((n) => mockJob(`Solo activa ${n}`, 'ACTIVE'))
  await page.reload()
  await expect(offerTitles(page)).toHaveCount(7)
  await expect(list).toHaveCount(0)

  jobs = [...active, ...paused, draft]
  await page.reload()
  await expect(offerTitles(page)).toHaveCount(7)
  await expect(list.locator('option:not([disabled])')).toHaveText([
    'Todas',
    'Activas',
    'Pausadas',
    'Borradores',
  ])
  await expect(list.locator('option:checked')).toHaveText('Todas')
  await expectCleanLayout(page)
  const before = requests

  await list.selectOption('Pausadas')
  await expect(offerTitles(page)).toHaveText(['Pausada 1', 'Pausada 2'])
  await expectCleanLayout(page)
  // With nobody to review in the filter, the column of those goes away.
  await list.selectOption('Borradores')
  await expect(offerTitles(page)).toHaveText(['Borrador 1'])
  await expectCleanLayout(page)
  await list.selectOption('Activas')
  await expect(offerTitles(page)).toHaveText(['Activa 1', 'Activa 2', 'Activa 3', 'Activa 4'])
  await list.selectOption('Todas')
  await expect(offerTitles(page)).toHaveCount(7)
  expect(requests).toBe(before)
})

test('en escritorio, muchas ofertas sin nadie por revisar no bajan el botón de la que sí tiene', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await answerWith(page, [
    mockJob('Con alguien por revisar', 'ACTIVE', 1),
    ...[1, 2, 3, 4, 5].map((n) => mockJob(`Borrador ${n}`, 'DRAFT')),
  ])
  await loginAs(page, SEED_EMPLOYER)

  await expect(page.getByRole('link', { name: /^Revisar postulantes/ })).toBeInViewport({
    ratio: 1,
  })
})

const LONG_TITLE =
  'Técnica o técnico Electromecánico de Mantenimiento Industrial y Automatización para Plantas de Procesamiento de Alimentos'
    .padEnd(120, 's')
    .slice(0, 120)
const TITLE_WITHOUT_SPACES = 'DESARROLLADOR/PROGRAMADOR/ANALISTA'

// Every line of text, inside the screen and inside whatever clips it.
async function expectNothingCut(page: Page) {
  const cut = await page.evaluate(async () => {
    await document.fonts.ready
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement!
      if (!node.textContent!.trim() || parent.closest('.sr-only, option')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const line of range.getClientRects()) {
        let { left, right } = { left: 0, right: document.documentElement.clientWidth }
        for (let box: Element | null = parent; box; box = box.parentElement) {
          if (getComputedStyle(box).overflowX === 'visible') continue
          const limits = box.getBoundingClientRect()
          left = Math.max(left, limits.left)
          right = Math.min(right, limits.right)
        }
        if (line.width > 0 && (line.left < left - 1 || line.right > right + 1))
          found.push(node.textContent!.trim())
      }
    }
    return found
  })
  expect(cut).toEqual([])
}

for (const percent of [100, 200]) {
  test(`a 320×568 y con la letra al ${percent} %, nada se desborda ni se corta`, async ({
    page,
  }) => {
    expect(LONG_TITLE).toHaveLength(120)
    await setTextSize(page, percent)
    await page.setViewportSize({ width: 320, height: 568 })
    const check = async () => {
      await expectCleanLayout(page)
      await expectNothingCut(page)
    }

    let jobs: unknown[] = [
      mockJob(LONG_TITLE, 'ACTIVE', 128, 12),
      mockJob(LONG_TITLE, 'PAUSED', 0, 12),
      mockJob(TITLE_WITHOUT_SPACES, 'ACTIVE', 1),
      mockJob(TITLE_WITHOUT_SPACES, 'CLOSED'),
      ...[1, 2, 3, 4, 5].map((n) => mockJob(`Electromecánico ${n}`, 'DRAFT')),
    ]
    await answerWith(page, jobs)
    await loginAs(page, SEED_EMPLOYER)
    await expect(offerTitles(page)).toHaveCount(9)
    await expect(page.getByLabel('Mostrar')).toBeVisible()
    await check()
    const sizes = await offerTitles(page).evaluateAll((titles) =>
      titles.map((title) => parseFloat(getComputedStyle(title).fontSize)),
    )
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16)
    const spaceLeft = await page.getByText('128', { exact: true }).evaluate((count) => {
      const block = count.closest('li')!.getBoundingClientRect()
      return block.right - count.getBoundingClientRect().right
    })
    expect(spaceLeft).toBeGreaterThan(0)

    jobs = []
    await answerWith(page, jobs)
    await page.reload()
    await expect(page.getByRole('link', { name: 'Crear la primera' })).toBeVisible()
    await check()

    await page.route(JOBS_REQUEST, (route) => route.abort())
    await page.reload()
    await expect(button(page, 'Reintentar')).toBeVisible()
    await check()
  })
}
