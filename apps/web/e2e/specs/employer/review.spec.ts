import { expect, type Page } from '@playwright/test'
import { button, expectCleanLayout, test } from '../../pages/employer/jobForm'
import { offerCard, PANEL } from '../../pages/employer/jobsPanel'
import {
  offerWithApplicants,
  pauseBetweenClicks,
  REVIEW_REQUEST,
  statusOf,
  withdrawByApi,
} from '../../pages/employer/applications'
import { loginAs } from '../../support/auth'

const ELENA = { firstName: 'Elena', lastName: 'Rojas' }
const BRUNO = { firstName: 'Bruno', lastName: 'Soto' }

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const card = (page: Page) => page.locator('[data-swipe-card]')
// Only in the card: the detail has headings of this level too, and it is still there for a moment.
const onCard = (page: Page) => card(page).getByRole('heading', { level: 2 })
const noMore = (page: Page) =>
  page.getByRole('heading', { name: 'No quedan postulantes por revisar' })
const notice = (page: Page, text: string) => page.getByText(text, { exact: true })
const unsure = (name: string) => `No sabemos si se guardó tu decisión sobre ${name}.`
const cardReturns = (name: string) => `${unsure(name)} Su tarjeta volverá a aparecer.`

const reviewed = (page: Page) =>
  page.waitForResponse(
    (response) => response.url().endsWith('/review') && response.request().method() === 'POST',
  )

function countReviews(page: Page) {
  const sent = { total: 0 }
  page.on('request', (request) => {
    if (request.url().endsWith('/review') && request.method() === 'POST') sent.total += 1
  })
  return sent
}

async function openDeck(page: Page, title: string) {
  await offerCard(page, title)
    .getByRole('link', { name: `Revisar postulantes de ${title}` })
    .click()
}

async function signInAs(page: Page, email: string) {
  await page.context().clearCookies()
  await loginAs(page, email)
}

test('de punta a punta: la empresa decide en el mazo y cada persona ve su respuesta', async ({
  page,
  company,
  own,
}) => {
  const { title, companyName, applicants } = await offerWithApplicants(page, company, own, [
    ELENA,
    BRUNO,
  ])
  const [elena, bruno] = applicants

  await expect(offerCard(page, title)).toContainText('2 por revisar')
  await openDeck(page, title)
  await expect(onCard(page)).toHaveText(elena!.name)
  await expectCleanLayout(page)

  const accepted = reviewed(page)
  await button(page, 'Aceptar').click()
  expect((await accepted).status()).toBe(200)
  await expect(onCard(page)).toHaveText(bruno!.name)
  await pauseBetweenClicks(page)
  const rejected = reviewed(page)
  await button(page, 'Rechazar').click()
  expect((await rejected).status()).toBe(200)
  await expect(noMore(page)).toBeVisible()

  await page.reload()
  await expect(noMore(page)).toBeVisible()
  await expect(button(page, 'Aceptar')).toHaveCount(0)
  await page.getByRole('link', { name: 'Volver a mis ofertas' }).click()
  await expect(page).toHaveURL(PANEL)
  await expect(offerCard(page, title)).toContainText('Activa. 1 aceptada, 1 rechazada.')
  await expectCleanLayout(page)

  await signInAs(page, elena!.email)
  await expect(page).not.toHaveURL(/ingresar/)
  await page.goto('/candidato/postulaciones')
  const main = page.getByRole('main')
  await expect(main).toContainText(`Le interesas a ${companyName}`)
  await expect(main.getByRole('button', { name: /^Confirmar Match/ })).toBeVisible()

  await signInAs(page, bruno!.email)
  await expect(page).not.toHaveURL(/ingresar/)
  await page.goto('/candidato/postulaciones')
  await expect(main).toContainText(`${companyName} no siguió contigo`)
  await expect(main.getByRole('button', { name: /^Confirmar Match/ })).toHaveCount(0)
})

test('desde el detalle: aceptar y rechazar quedan guardados', async ({ page, company, own }) => {
  const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA, BRUNO])
  const [elena, bruno] = applicants
  const openDetail = async (name: string) => {
    await page.getByRole('link', { name: `Ver detalle de ${name}` }).click()
    await expect(heading(page)).toHaveText(name)
  }
  const expectNoButtons = async () => {
    await expect(button(page, 'Aceptar')).toHaveCount(0)
    await expect(button(page, 'Rechazar')).toHaveCount(0)
  }

  await openDeck(page, title)
  await openDetail(elena!.name)
  // Held, to see the screen while it saves.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(REVIEW_REQUEST, async (route) => {
    await held
    await route.continue()
  })
  await button(page, 'Aceptar').click()
  await expect(page.getByRole('button', { name: 'Aceptar' })).toBeDisabled()
  await expect(button(page, 'Rechazar')).toBeDisabled()
  release()

  const acceptedLine = `Falta que ${elena!.name} confirme`
  await expect(notice(page, `Aceptaste a ${elena!.name}.`)).toBeVisible()
  await expect(notice(page, acceptedLine)).toBeVisible()
  await expectNoButtons()
  await expect(heading(page)).toBeFocused()
  await expect(button(page, 'Ver su CV')).toBeVisible()
  await expectCleanLayout(page)
  await page.unroute(REVIEW_REQUEST)
  await page.reload()
  await expect(notice(page, acceptedLine)).toBeVisible()
  await expectNoButtons()

  await page.getByRole('link', { name: 'Volver a postulantes' }).click()
  await expect(onCard(page)).toHaveText(bruno!.name)
  await openDetail(bruno!.name)
  await expect(button(page, 'Ver su CV')).toBeVisible()
  await button(page, 'Rechazar').click()

  await expect(notice(page, `Rechazaste a ${bruno!.name}.`)).toBeVisible()
  await expect(notice(page, 'Rechazaste esta postulación')).toBeVisible()
  await expectNoButtons()
  await expect(button(page, 'Ver su CV')).toHaveCount(0)
  await expect(heading(page)).toBeFocused()
  await expectCleanLayout(page)
  await page.reload()
  await expect(notice(page, 'Rechazaste esta postulación')).toBeVisible()
  await expectNoButtons()
  await expect(button(page, 'Ver su CV')).toHaveCount(0)
  expect(await statusOf(page, elena!)).toBe('ACCEPTED')
  expect(await statusOf(page, bruno!)).toBe('REJECTED')
})

test('desde el detalle: si no se guarda, lo dice y los botones siguen', async ({
  page,
  company,
  own,
}) => {
  const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA])
  const [elena] = applicants
  await openDeck(page, title)
  await page.getByRole('link', { name: `Ver detalle de ${elena!.name}` }).click()
  await page.route(REVIEW_REQUEST, (route) => route.abort())

  await button(page, 'Aceptar').click()
  await expect(notice(page, `${unsure(elena!.name)} Inténtalo de nuevo.`)).toBeVisible()
  await expect(button(page, 'Aceptar')).toBeEnabled()
  await expect(button(page, 'Rechazar')).toBeEnabled()
  await expect(button(page, 'Aceptar')).toBeFocused()
  await expectCleanLayout(page)
  expect(await statusOf(page, elena!)).toBe('PENDING')
})

// With reduced motion the next card takes the place of the decided one at once, so nothing but the
// pause of the deck keeps the second click from reaching it.
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  const motion = reducedMotion === 'reduce' ? 'con movimiento reducido' : 'con animación'
  test(`un doble clic o doble toque en "Rechazar" guarda una sola decisión, ${motion}`, async ({
    page,
    isMobile,
    company,
    own,
  }) => {
    await page.emulateMedia({ reducedMotion })
    const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA, BRUNO])
    const [elena, bruno] = applicants
    await openDeck(page, title)
    await expect(onCard(page)).toHaveText(elena!.name)
    const sent = countReviews(page)
    const response = reviewed(page)

    // On a point of the screen, because after the last person the button is no longer there.
    const rejectTwice = async () => {
      const { x, y, width, height } = (await button(page, 'Rechazar').boundingBox())!
      const at = [x + width / 2, y + height / 2] as const
      if (!isMobile) return page.mouse.dblclick(...at)
      await page.touchscreen.tap(...at)
      await page.touchscreen.tap(...at)
    }
    await rejectTwice()

    expect((await response).status()).toBe(200)
    await expect(onCard(page)).toHaveText(bruno!.name)
    await expect(card(page)).not.toHaveAttribute('data-pull')
    expect(sent.total).toBe(1)
    expect(await statusOf(page, elena!)).toBe('REJECTED')
    expect(await statusOf(page, bruno!)).toBe('PENDING')
    await page.reload()
    await expect(onCard(page)).toHaveText(bruno!.name)

    // After the last one, the second click would land on the link that leaves the screen.
    await rejectTwice()
    await expect(noMore(page)).toBeVisible()
    await pauseBetweenClicks(page)
    await expect(page).toHaveURL(/\/postulantes$/)
    expect(await statusOf(page, bruno!)).toBe('REJECTED')
  })
}

test('si se pierde la respuesta, la persona vuelve detrás y vale la primera decisión', async ({
  page,
  company,
  own,
}) => {
  const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA, BRUNO])
  const [elena, bruno] = applicants
  await openDeck(page, title)
  await expect(onCard(page)).toHaveText(elena!.name)
  // The API saves it, and the answer never gets to the web.
  let saved = 0
  await page.route(
    REVIEW_REQUEST,
    async (route) => {
      saved = (await route.fetch()).status()
      await route.abort()
    },
    { times: 1 },
  )

  await button(page, 'Aceptar').click()
  await expect(notice(page, cardReturns(elena!.name))).toBeVisible()
  expect(saved).toBe(200)
  await expect(onCard(page)).toHaveText(bruno!.name)
  await expect(card(page)).not.toHaveAttribute('data-pull')
  await expect(onCard(page)).toHaveText(bruno!.name)
  await expectCleanLayout(page)

  await pauseBetweenClicks(page)
  await button(page, 'Rechazar').click()
  await expect(onCard(page)).toHaveText(elena!.name)
  await pauseBetweenClicks(page)
  const again = reviewed(page)
  await button(page, 'Rechazar').click()

  expect((await again).status()).toBe(409)
  await expect(notice(page, `Ya habías aceptado a ${elena!.name}.`)).toBeVisible()
  await expect(noMore(page)).toBeVisible()
  expect(await statusOf(page, elena!)).toBe('ACCEPTED')
  expect(await statusOf(page, bruno!)).toBe('REJECTED')
})

test('sin conexión, la tarjeta vuelve y el segundo intento la guarda', async ({
  page,
  company,
  own,
}) => {
  const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA])
  const [elena] = applicants
  await openDeck(page, title)
  await expect(onCard(page)).toHaveText(elena!.name)
  await page.route(REVIEW_REQUEST, (route) => route.abort(), { times: 1 })

  await button(page, 'Aceptar').click()
  await expect(notice(page, cardReturns(elena!.name))).toBeVisible()
  await expect(onCard(page)).toHaveText(elena!.name)
  await expect(card(page)).not.toHaveAttribute('data-pull')
  // It slides back in, and until it stops it sticks out of the screen.
  await expect.poll(() => card(page).evaluate((el) => el.getAnimations().length)).toBe(0)
  await expect(card(page)).toBeInViewport()
  await expectCleanLayout(page)
  expect(await statusOf(page, elena!)).toBe('PENDING')

  await pauseBetweenClicks(page)
  const response = reviewed(page)
  await button(page, 'Aceptar').click()
  expect((await response).status()).toBe(200)
  await expect(noMore(page)).toBeVisible()
  await page.reload()
  await expect(noMore(page)).toBeVisible()
  expect(await statusOf(page, elena!)).toBe('ACCEPTED')
})

test('si la persona se retira mientras la empresa la mira, lo dice y no vuelve', async ({
  page,
  company,
  own,
}) => {
  const { title, applicants } = await offerWithApplicants(page, company, own, [ELENA, BRUNO])
  const [elena, bruno] = applicants
  await openDeck(page, title)
  await expect(onCard(page)).toHaveText(elena!.name)
  await withdrawByApi(page, elena!)

  const fromDeck = reviewed(page)
  await button(page, 'Aceptar').click()
  expect((await fromDeck).status()).toBe(409)
  await expect(notice(page, `${elena!.name} retiró su postulación.`)).toBeVisible()
  await expect(onCard(page)).toHaveText(bruno!.name)
  await expect(card(page)).not.toHaveAttribute('data-pull')

  await page.getByRole('link', { name: `Ver detalle de ${bruno!.name}` }).click()
  await expect(heading(page)).toHaveText(bruno!.name)
  await withdrawByApi(page, bruno!)
  await button(page, 'Aceptar').click()

  await expect(notice(page, `${bruno!.name} retiró su postulación.`)).toBeVisible()
  await expect(notice(page, `${bruno!.name} se retiró`)).toBeVisible()
  await expect(button(page, 'Aceptar')).toHaveCount(0)
  await expect(button(page, 'Rechazar')).toHaveCount(0)
  await expect(button(page, 'Ver su CV')).toHaveCount(0)
  await expectCleanLayout(page)
  await page.getByRole('link', { name: 'Volver a postulantes' }).click()
  await expect(noMore(page)).toBeVisible()
})
