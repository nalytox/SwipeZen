import { expect, test, type Page } from '@playwright/test'
import { simulateReview, pauseBetweenClicks } from '../../pages/employer/applications'
import { loginAs, menu, SEED_EMPLOYER } from '../../support/auth'
import { setTextSize } from '../../support/textSize'

async function openDeck(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await loginAs(page, SEED_EMPLOYER)
  await page
    .getByRole('link', { name: /revisar postulantes/i })
    .first()
    .click()
  await expect(page.getByRole('button', { name: 'Aceptar' })).toBeVisible()
  // The deck ignores clicks for a moment when its first card shows up.
  await pauseBetweenClicks(page)
}

test('en un celular chico los botones del mazo quedan sobre el menú, sin bajar la página', async ({
  page,
}) => {
  await simulateReview(page)
  await openDeck(page, 320, 568)

  const nav = (await menu(page, 'Empresa').boundingBox())!
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  for (const name of ['Rechazar', 'Aceptar']) {
    const button = (await page.getByRole('button', { name }).boundingBox())!
    expect(button.y + button.height, name).toBeLessThanOrEqual(nav.y)
  }

  const onCard = page.getByRole('heading', { level: 2 })
  const first = await onCard.textContent()
  await page.getByRole('button', { name: 'Aceptar' }).click()
  await expect(onCard).not.toHaveText(first!)
  await expect(onCard).toBeVisible()
})

for (const [percent, width, height] of [
  [100, 360, 640],
  [150, 375, 667],
  [200, 320, 568],
] as const) {
  test(`con la letra al ${percent} %, la tarjeta no se corta y Tab no deja nada debajo de una barra`, async ({
    page,
  }) => {
    await setTextSize(page, percent)
    await openDeck(page, width, height)

    const card = page.locator('[data-swipe-card] article')
    const right = await card.evaluate((el) => el.getBoundingClientRect().left + el.scrollWidth)
    expect(right).toBeLessThanOrEqual(width)

    await page.locator('[data-swipe-card]').focus()
    for (const stop of ['Ver detalle', 'Rechazar', 'Aceptar', 'Ofertas']) {
      await page.keyboard.press('Tab')
      const { text, covered } = await page.evaluate(() => {
        const el = document.activeElement!
        const { left, right, top, bottom } = el.getBoundingClientRect()
        const middle = (left + right) / 2
        const covered = [top + 2, bottom - 2].some(
          (y) => !el.contains(document.elementFromPoint(middle, y)),
        )
        return { text: el.textContent!.trim(), covered }
      })
      expect(text).toBe(stop)
      expect(covered, stop).toBe(false)
    }
  })
}

// Only with a large text are the buttons of the deck fixed: the halves have to meet the card.
test('al enfocar un botón que ya está fijo la página no se mueve', async ({ page }) => {
  await setTextSize(page, 150)
  await openDeck(page, 375, 812)
  await page.evaluate(() => window.scrollTo(0, 40))
  const scrollY = () => page.evaluate(() => window.scrollY)
  expect(await scrollY()).toBe(40)

  for (const control of [
    menu(page, 'Empresa').getByRole('link', { name: 'Perfil' }),
    page.getByRole('button', { name: 'Aceptar' }),
  ]) {
    await control.focus()
    expect(await scrollY()).toBe(40)
  }
})
