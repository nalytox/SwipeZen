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
