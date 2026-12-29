import { expect, test } from '@playwright/test'
import { loginAs, menu, SEED_CANDIDATE } from '../support/auth'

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
