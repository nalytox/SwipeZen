import { expect, type Page } from '@playwright/test'
import type { CreatedOffer } from './offers'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// Through the wizard, with an offer that asks nothing.
export async function applyTo(page: Page, offer: CreatedOffer) {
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
