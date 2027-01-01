import { expect, type Page } from '@playwright/test'
import { button, expectStatus, NEW_JOB, writeJob, type JobText } from './jobForm'

const title = (page: Page) => page.getByRole('heading', { level: 1 })

// As the company of the page. Gives the id of the offer.
export async function publishJob(page: Page, job: JobText) {
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  return new URL(page.url()).pathname.split('/').at(-2)!
}

// As the candidate of the page, to an offer without questions.
export async function applyTo(page: Page, jobId: string, coverLetter?: string) {
  await page.goto(`/candidato/ofertas/${jobId}/postular`)
  await expect(title(page)).toHaveText('Sin preguntas')
  for (const next of [
    'Revisa tus respuestas',
    'Carta de interés',
    'Resumen',
    'Confirma tu postulación',
  ]) {
    await button(page, 'Siguiente').click()
    await expect(title(page)).toHaveText(next)
    if (next === 'Carta de interés' && coverLetter) {
      await page.getByLabel(/Cuenta por qué te interesa/).fill(coverLetter)
    }
  }
  await button(page, 'Confirmar postulación').click()
  await expect(title(page)).toHaveText('Postulación enviada')
}
