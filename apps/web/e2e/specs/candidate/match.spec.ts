import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import { applyTo, button } from '../../pages/candidate/applications'
import { COMPANY, test, type CreatedOffer } from '../../pages/candidate/offers'

const PATH = '/candidato/postulaciones'
const MATCHES = '**/api/v1/matches'

const confirmButton = (page: Page, { title }: CreatedOffer) =>
  button(page, `Confirmar Match con ${COMPANY.name} por ${title}`)

test('confirmar una aceptada lleva a Hay Match, y de ahí a seguir explorando', async ({
  page,
  own,
}) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await own.decide(offer!, 'ACCEPTED')

  await page.goto(PATH)
  await confirmButton(page, offer!).dblclick()
  await expect(page).toHaveURL(/\/candidato\/matches\/[\da-f-]{36}$/)
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Hay Match')
  await expect(title).toBeFocused()
  await expect(page.getByRole('main')).toContainText(COMPANY.name)
  await expect(page.getByRole('main')).toContainText(offer!.title)
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  expect(await own.applicationsTo(offer!)).toMatchObject([{ status: 'MATCH' }])

  await page.reload()
  await expect(title).toHaveText('Hay Match')
  await expect(page.getByRole('link', { name: 'Ver contacto' })).toBeVisible()
  await page.getByRole('link', { name: 'Seguir explorando' }).click()
  await expect(page).toHaveURL('/candidato')

  await page.goto(PATH)
  await expect(page.getByText(`Hiciste Match con ${COMPANY.name}`)).toBeVisible()
  await expect(page.getByText('Te toca a ti')).toHaveCount(0)
})

test('si falla al confirmar avisa, y reintentar funciona', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await own.decide(offer!, 'ACCEPTED')
  await page.route(MATCHES, (route) => route.abort())

  await page.goto(PATH)
  await confirmButton(page, offer!).click()
  await expect(
    page.getByText(`No sabemos si tu Match con ${COMPANY.name} quedó confirmado`),
  ).toBeVisible()
  await expect(confirmButton(page, offer!)).toBeFocused()

  await page.unroute(MATCHES)
  await confirmButton(page, offer!).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hay Match')
})

test('si confirmó en otra pestaña, lo dice sin tono de error', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await own.decide(offer!, 'ACCEPTED')
  await page.goto(PATH)
  const other = await page.context().newPage()
  await other.goto(PATH)
  await confirmButton(other, offer!).click()
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('Hay Match')

  await confirmButton(page, offer!).click()
  await expect(page.getByText('ya está confirmado')).toBeVisible()
  await expect(page.getByText(`Hiciste Match con ${COMPANY.name}`)).toBeVisible()
})

test('un Match que no existe ofrece volver a Matches', async ({ page, own }) => {
  await own.signUp({ isReady: true })
  await page.goto(`/candidato/matches/${randomUUID()}`)
  await expect(page.getByRole('heading', { name: 'No encontramos este Match' })).toBeVisible()
  await page.getByRole('link', { name: 'Ir a Matches' }).click()
  await expect(page).toHaveURL('/candidato/matches')
})

test('«Ver contacto» lleva a la lista, con el correo y el teléfono de la empresa', async ({
  page,
  own,
}) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await page.goto('/candidato/matches')
  await expect(page.getByRole('heading', { name: 'Aún no tienes Matches' })).toBeVisible()
  await applyTo(page, offer!)
  await own.decide(offer!, 'ACCEPTED')
  await page.goto(PATH)
  await confirmButton(page, offer!).click()
  await page.getByRole('link', { name: 'Ver contacto' }).click()

  await expect(page).toHaveURL('/candidato/matches')
  const match = page.getByRole('article').filter({ hasText: COMPANY.name })
  await expect(match).toHaveCount(1)
  await expect(match).toContainText(offer!.title)
  await expect(match.getByRole('link', { name: COMPANY.contactEmail })).toHaveAttribute(
    'href',
    `mailto:${COMPANY.contactEmail}`,
  )
  await expect(match.getByRole('link', { name: COMPANY.phone })).toHaveAttribute(
    'href',
    `tel:${COMPANY.phone.replaceAll(' ', '')}`,
  )
  await expectNoHorizontalOverflow(page)
})

test('si la lista de Matches no carga, deja reintentar', async ({ page, own }) => {
  await own.signUp({ isReady: true })
  await page.route(MATCHES, (route) => route.abort())
  await page.goto('/candidato/matches')
  await expect(page.getByText('No pudimos cargar tus Matches')).toBeVisible()
  await page.unroute(MATCHES)
  await button(page, 'Reintentar').click()
  await expect(page.getByRole('heading', { name: 'Aún no tienes Matches' })).toBeVisible()
})
