import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import { applyTo, button } from '../../pages/candidate/applications'
import { COMPANY, test, type CreatedOffer } from '../../pages/candidate/offers'

const PATH = '/candidato/postulaciones'
const MATCHES = '**/api/v1/matches'
const MATCH_ID = '7d0b7a52-3f0e-4c1b-9a55-0c8f1c1d2e3f'

const confirmButton = (page: Page, { title }: CreatedOffer) =>
  button(page, `Confirmar Match con ${COMPANY.name} por ${title}`)

// Until B4.3 brings the endpoints. The answers follow C-04.
async function simulateMatches(page: Page, { id, title }: CreatedOffer) {
  const sent: unknown[] = []
  const match = {
    id: MATCH_ID,
    createdAt: '2026-12-28T12:00:00.000Z',
    jobOffer: { id, title },
    counterpart: { name: COMPANY.name, avatarFileId: null },
    counterpartContact: { email: 'contacto@example.com', phone: null },
  }
  await page.route(MATCHES, (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ status: 201, json: match })
  })
  await page.route(`${MATCHES}/${MATCH_ID}`, (route) => route.fulfill({ json: match }))
  return sent
}

test('confirmar una aceptada lleva a Hay Match, y de ahí a seguir explorando', async ({
  page,
  own,
}) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await own.decide(offer!, 'ACCEPTED')
  const sent = await simulateMatches(page, offer!)

  await page.goto(PATH)
  await confirmButton(page, offer!).dblclick()
  await expect(page).toHaveURL(`/candidato/matches/${MATCH_ID}`)
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Hay Match')
  await expect(title).toBeFocused()
  await expect(page.getByRole('main')).toContainText(COMPANY.name)
  await expect(page.getByRole('main')).toContainText(offer!.title)
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  expect(sent).toEqual([{ applicationId: expect.any(String) }])

  await page.reload()
  await expect(title).toHaveText('Hay Match')
  await expect(page.getByRole('link', { name: 'Ver contacto' })).toBeVisible()
  await page.getByRole('link', { name: 'Seguir explorando' }).click()
  await expect(page).toHaveURL('/candidato')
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
  await simulateMatches(page, offer!)
  await confirmButton(page, offer!).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hay Match')
})

test('un Match que no existe ofrece volver a Matches', async ({ page, own }) => {
  await own.signUp({ isReady: true })
  await page.goto(`/candidato/matches/${MATCH_ID}`)
  await expect(page.getByRole('heading', { name: 'No encontramos este Match' })).toBeVisible()
  await page.getByRole('link', { name: 'Ir a Matches' }).click()
  await expect(page).toHaveURL('/candidato/matches')
})
