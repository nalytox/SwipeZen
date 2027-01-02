import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import { setTextSize } from '../../support/textSize'
import { COMPANY, OWN_DECK, test } from '../../pages/candidate/offers'

const PENDING = '**/api/v1/feed/pending'

async function interestedIn(page: Page, titles: string[]) {
  await page.goto(OWN_DECK)
  const card = page.getByRole('group', { name: 'Ofertas: tarjeta actual' })
  for (const title of titles) {
    await expect(card.getByRole('heading')).toHaveText(title)
    const saved = page.waitForResponse('**/api/v1/feed/jobs/*/swipe')
    await page.getByRole('button', { name: 'Me interesa', exact: true }).click()
    expect((await saved).status()).toBe(204)
  }
}

// The menu is a list too.
const offers = (page: Page) => page.getByRole('main').getByRole('listitem')
const offerTitles = (page: Page) => offers(page).getByRole('heading')

test('lo que interesa queda en Por completar, y al descartarlo no vuelve', async ({
  page,
  own,
}) => {
  await own.createOffers([{ title: 'Tapicera' }, { title: 'Barnizador' }])
  await own.signUp()
  await interestedIn(page, ['Tapicera', 'Barnizador'])

  await page.getByRole('link', { name: 'Por completar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Por completar')
  await expect(offerTitles(page)).toHaveText(['Barnizador', 'Tapicera'])
  await expect(offers(page).first()).toContainText(COMPANY.name)
  await expectNoHorizontalOverflow(page)

  await page.getByRole('button', { name: `Descartar Barnizador de ${COMPANY.name}` }).click()
  await expect(offerTitles(page)).toHaveText(['Tapicera'])
  await page.reload()
  await expect(offerTitles(page)).toHaveText(['Tapicera'])

  await page.goto(OWN_DECK)
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
})

test('con la red lenta, lo recién decidido aparece en la lista cuando se guarda', async ({
  page,
  own,
}) => {
  await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp()
  await page.goto(OWN_DECK)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/v1/feed/jobs/*/swipe', async (route) => {
    await held
    await route.continue()
  })

  await page.getByRole('button', { name: 'Me interesa', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Por ahora es todo' })).toBeVisible()
  const listed = page.waitForResponse(PENDING)
  await page.getByRole('link', { name: 'Por completar', exact: true }).click()
  expect(await (await listed).json()).toEqual([])
  await expect(page.getByRole('status')).toHaveText('Guardando tu decisión')
  await expect(page.getByText('Nada por completar')).toHaveCount(0)

  release()
  await expect(offerTitles(page)).toHaveText(['Tapicera'])
})

test('una que dejó de estar activa solo se puede quitar', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp()
  await interestedIn(page, ['Tapicera'])
  await own.pause(offer!)

  await page.goto('/candidato/por-completar')
  await expect(page.getByText('Ya no está disponible')).toBeVisible()
  await expect(page.getByText('Postular', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: `Quitar de la lista Tapicera de ${COMPANY.name}` }).click()
  await expect(offers(page)).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('link', { name: /explorar/i })).toBeVisible()
})

for (const percent of [100, 200]) {
  test(`a 320 px y con la letra al ${percent} %, un cargo de una palabra muy larga se puede leer`, async ({
    page,
    own,
  }) => {
    const word = 'Otorrinolaringologoelectroencefalografistaneurofisiologo'
    const [open, paused] = await own.createOffers([{ title: word }, { title: `${word}s` }])
    await own.signUp()
    await interestedIn(page, [word, `${word}s`])
    await own.pause(paused!)
    await setTextSize(page, percent)
    await page.setViewportSize({ width: 320, height: 568 })

    const expectReadable = async (count: number) => {
      const titles = page.getByRole('main').getByRole('heading', { name: word })
      await expect(titles).toHaveCount(count)
      for (const title of await titles.all()) {
        const size = await title.evaluate((element) =>
          parseFloat(getComputedStyle(element).fontSize),
        )
        expect(size).toBeGreaterThanOrEqual((12 * percent) / 100)
      }
      await expectNoHorizontalOverflow(page)
    }
    await page.goto('/candidato/por-completar')
    await expectReadable(2)
    await page.goto(`/candidato/ofertas/${open!.id}`)
    await expectReadable(1)
  })
}

test('si falla la carga o el descarte, avisa y deja reintentar', async ({ page, own }) => {
  await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp()
  await interestedIn(page, ['Tapicera'])

  await page.route(PENDING, (route) => route.abort())
  await page.goto('/candidato/por-completar')
  const retry = page.getByRole('button', { name: 'Reintentar' })
  await expect(retry).toBeVisible()
  await page.unroute(PENDING)
  await retry.click()
  await expect(offerTitles(page)).toHaveText(['Tapicera'])

  await page.route(`${PENDING}/*/discard`, (route) => route.abort())
  const discard = page.getByRole('button', { name: `Descartar Tapicera de ${COMPANY.name}` })
  await discard.click()
  await expect(page.getByText(/No sabemos si quitamos/).first()).toBeVisible()
  await expect(discard).toBeFocused()
  await page.unroute(`${PENDING}/*/discard`)
  await discard.click()
  await expect(offerTitles(page)).toHaveCount(0)
})
