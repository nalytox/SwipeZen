import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import { COMPANY, OWN_DECK, test, type CreatedOffer } from '../../pages/candidate/offers'

const MINE = '**/api/v1/applications/mine'
const WITHDRAW = '**/api/v1/applications/*/withdraw'
const PATH = '/candidato/postulaciones'
const WITHDRAWN = `Te retiraste de ${COMPANY.name}`

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const withdrawButton = (page: Page, { title }: CreatedOffer) =>
  button(page, `Retirar postulación a ${title} de ${COMPANY.name}`)

// Through the wizard, with an offer that asks nothing.
async function applyTo(page: Page, offer: CreatedOffer) {
  await page.goto(`/candidato/ofertas/${offer.id}/postular`)
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Sin preguntas')
  for (const next of [
    'Revisa tus respuestas',
    'Carta de interés',
    'Resumen',
    'Confirma tu postulación',
  ]) {
    await button(page, 'Siguiente').click()
    await expect(title).toHaveText(next)
  }
  await button(page, 'Confirmar postulación').click()
  await expect(title).toHaveText('Postulación enviada')
}

test('de la postulación enviada a la lista, y retirarla es definitivo', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await page.goto(PATH)
  await expect(page.getByRole('heading', { name: 'Aún no postulas' })).toBeVisible()
  await applyTo(page, offer!)
  await page.getByRole('link', { name: 'Ver postulaciones' }).click()

  await expect(page).toHaveURL(PATH)
  await expect(page.getByText(`${COMPANY.name} aún no responde`)).toBeVisible()
  await expect(page.getByRole('note')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)

  await withdrawButton(page, offer!).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('no podrás volver a postular a esta oferta')
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(withdrawButton(page, offer!)).toBeFocused()

  await withdrawButton(page, offer!).click()
  await dialog.getByRole('button', { name: 'Retirar', exact: true }).click()
  await expect(page.getByText(WITHDRAWN)).toBeVisible()
  await expect(withdrawButton(page, offer!)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(WITHDRAWN)).toBeVisible()
  expect(await own.applicationsTo(offer!)).toMatchObject([{ status: 'WITHDRAWN' }])

  await page.goto(OWN_DECK)
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
})

test('una aceptada va primero, y declinarla la retira', async ({ page, own }) => {
  const [accepted, pending] = await own.createOffers([
    { title: 'Tapicera' },
    { title: 'Barnizador' },
  ])
  await own.signUp({ isReady: true })
  await applyTo(page, accepted!)
  await applyTo(page, pending!)
  await own.decide(accepted!, 'ACCEPTED')

  await page.goto(PATH)
  const first = page.getByRole('main').getByRole('listitem').first()
  await expect(first).toContainText('Te toca a ti')
  await expect(first).toContainText(accepted!.title)
  await expectNoHorizontalOverflow(page)
  await button(page, `Declinar ${accepted!.title} de ${COMPANY.name}`).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Declinar', exact: true }).click()
  await expect(page.getByText(WITHDRAWN)).toBeVisible()
  await expect(page.getByText('Te toca a ti')).toHaveCount(0)
  await expect(withdrawButton(page, pending!)).toBeVisible()
  expect(await own.applicationsTo(accepted!)).toMatchObject([{ status: 'WITHDRAWN' }])
})

test('si la empresa la rechazó mientras tanto, lo muestra y no la retira', async ({
  page,
  own,
}) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await page.goto(PATH)
  await withdrawButton(page, offer!).click()
  await own.decide(offer!, 'REJECTED')
  await page.getByRole('dialog').getByRole('button', { name: 'Retirar', exact: true }).click()

  await expect(page.getByText('Tu postulación a «Tapicera» ya había cambiado.')).toBeVisible()
  await expect(page.getByText(`${COMPANY.name} no siguió contigo`)).toBeVisible()
  expect(await own.applicationsTo(offer!)).toMatchObject([{ status: 'REJECTED' }])
})

test('si falla la carga o el retiro, avisa y deja reintentar', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await applyTo(page, offer!)
  await page.route(MINE, (route) => route.abort())
  await page.goto(PATH)
  await expect(page.getByText('No pudimos cargar la lista')).toBeVisible()
  await page.unroute(MINE)
  await button(page, 'Reintentar').click()
  await withdrawButton(page, offer!).click()

  await page.route(WITHDRAW, (route) => route.abort())
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Retirar', exact: true })
  await confirm.click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await expect(confirm).toBeFocused()
  await page.unroute(WITHDRAW)
  await confirm.click()
  await expect(page.getByText(WITHDRAWN)).toBeVisible()
})
