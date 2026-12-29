import { expect, test } from '@playwright/test'
import { loginAs, menu, SEED_CANDIDATE, SEED_EMPLOYER, SEED_PASSWORD } from '../support/auth'
import { setTextSize } from '../support/textSize'

test('si una pantalla no se puede descargar, avisa una vez y el enlace sirve cuando vuelve la red', async ({
  page,
}) => {
  await loginAs(page, SEED_CANDIDATE)
  const link = menu(page, 'Candidato').getByRole('link', { name: 'Postulaciones' })
  await expect(link).toBeVisible()
  const file = '**/ApplicationsView.vue*'
  await page.route(file, (route) => route.abort('internetdisconnected'))

  await link.click()

  await expect(page.getByText(/^No pudimos abrir la pantalla/)).toHaveCount(1)
  await expect(page).toHaveURL('/candidato')

  await page.unroute(file)
  await link.click()
  await expect(page).toHaveURL('/candidato/postulaciones')
})

test('un enlace lleva el foco al título de la pantalla nueva, sin contorno si fue con el mouse', async ({
  page,
}) => {
  await page.goto('/ingresar')
  await expect(page).toHaveTitle('Ingresar · SwipeZen')
  await expect(page.locator('body')).toBeFocused()

  await page.getByRole('link', { name: 'Crear cuenta' }).click()

  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Crea tu cuenta')
  await expect(title).toBeFocused()
  await expect(title).toHaveCSS('outline-style', 'none')
  await expect(page).toHaveTitle('Crear cuenta · SwipeZen')
})

test('al ingresar con Enter, el foco va al título de Explorar sin contorno', async ({ page }) => {
  await page.goto('/ingresar')
  await page.getByLabel('Correo').fill(SEED_CANDIDATE)
  await page.getByLabel('Contraseña', { exact: true }).fill(SEED_PASSWORD)
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/candidato')
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toBeFocused()
  await expect(title).toHaveCSS('outline-style', 'none')
})

test('si la sesión no se pudo recuperar, recargar el ingreso lleva a la pantalla pedida', async ({
  page,
}) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await page.route('**/api/v1/auth/refresh', (route) => route.abort())
  await page.goto('/candidato/postulaciones')
  await expect(page).toHaveURL('/ingresar?redirect=/candidato/postulaciones')

  await page.unroute('**/api/v1/auth/refresh')
  await page.reload()

  await expect(page).toHaveURL('/candidato/postulaciones')
})

for (const [area, email] of [
  ['Candidato', SEED_CANDIDATE],
  ['Empresa', SEED_EMPLOYER],
] as const) {
  for (const percent of [100, 200]) {
    test(`${area}: a 320 px y con la letra al ${percent} %, cada enlace del menú mide 44 px y muestra su nombre entero`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'En escritorio el menú va arriba')
      await page.setViewportSize({ width: 320, height: 640 })
      await setTextSize(page, percent)
      await loginAs(page, email)

      const links = menu(page, area).getByRole('link')
      await expect(links.first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const sizes = await links.evaluateAll((all) =>
        all.map((link) => {
          const { left, right, width, height } = link.getBoundingClientRect()
          const text = document.createRange()
          text.selectNodeContents(link)
          const label = text.getBoundingClientRect()
          return {
            name: link.textContent?.trim(),
            width: Math.round(width * 10) / 10,
            height,
            isWhole: label.left >= left - 0.5 && label.right <= right + 0.5,
            isOnScreen: left >= 0 && right <= window.innerWidth,
          }
        }),
      )
      for (const size of sizes) {
        expect(size.width, JSON.stringify(sizes)).toBeGreaterThanOrEqual(44)
        expect(size.height).toBeGreaterThanOrEqual(44)
        expect(size, JSON.stringify(sizes)).toMatchObject({ isWhole: true, isOnScreen: true })
      }
    })
  }
}
