import { expect, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import {
  COMPANY,
  OWN_DECK,
  RESUME_FILE,
  RESUME_NAME,
  test,
  type CreatedOffer,
} from '../../pages/candidate/offers'

const APPLY = '**/api/v1/applications'
const QUESTIONS = ['¿Trabajas con madera nativa?', '¿Puedes viajar?']
const LETTER = 'Llevo seis años restaurando muebles.'

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function answer(page: Page, question: string, value: 'Sí' | 'No') {
  await page.getByRole('group', { name: question }).getByText(value, { exact: true }).click()
}

async function openWizard(page: Page, offer: CreatedOffer) {
  await page.goto(`/candidato/ofertas/${offer.id}/postular`)
}

// From the letter to the last step, with nothing written.
async function goToConfirm(page: Page) {
  for (const next of ['Carta de interés', 'Resumen', 'Confirma tu postulación']) {
    await button(page, 'Siguiente').click()
    await expect(title(page)).toHaveText(next)
  }
}

test('del detalle a la postulación enviada, en cinco pasos', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera', questions: QUESTIONS }])
  await own.signUp({ isReady: true })
  await page.goto(`/candidato/ofertas/${offer!.id}`)
  await button(page, 'Me interesa').click()

  await expect(title(page)).toHaveText('Dos preguntas')
  await expect(title(page)).toBeFocused()
  await expect(page.getByText(`Las hace ${COMPANY.name}.`)).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await button(page, 'Te faltan 2 respuestas').click()
  await expect(page.getByText('Responde esta pregunta para continuar.')).toHaveCount(2)
  await answer(page, QUESTIONS[0]!, 'Sí')
  await expect(button(page, 'Te falta una respuesta')).toBeVisible()
  await answer(page, QUESTIONS[1]!, 'No')
  await button(page, 'Siguiente').click()

  await expect(title(page)).toHaveText('Revisa tus respuestas')
  await expect(title(page)).toBeFocused()
  await expect(page.getByRole('main')).toContainText(`${QUESTIONS[1]}No`)
  await button(page, 'Siguiente').click()

  await page.getByLabel(/Cuenta por qué te interesa/).fill(LETTER)
  await expectNoHorizontalOverflow(page)
  // The draft survives a reload, in the same step.
  await page.reload()
  await expect(title(page)).toHaveText('Carta de interés')
  await expect(page.getByLabel(/Cuenta por qué te interesa/)).toHaveValue(LETTER)
  await button(page, 'Siguiente').click()

  await expect(title(page)).toHaveText('Resumen')
  for (const text of [offer!.title, COMPANY.name, LETTER, RESUME_NAME, `${QUESTIONS[0]} Sí`]) {
    await expect(page.getByRole('main')).toContainText(text)
  }
  await expectNoHorizontalOverflow(page)
  await button(page, 'Siguiente').click()
  expect(await own.applicationsTo(offer!)).toEqual([])
  await button(page, 'Confirmar postulación').click()

  await expect(title(page)).toHaveText('Postulación enviada')
  await expectNoHorizontalOverflow(page)
  expect(await own.applicationsTo(offer!)).toEqual([
    {
      status: 'PENDING',
      coverLetter: LETTER,
      resume: RESUME_NAME,
      answers: [
        { text: QUESTIONS[0], answer: true },
        { text: QUESTIONS[1], answer: false },
      ],
    },
  ])

  await page.goto(OWN_DECK)
  await expect(page.getByRole('heading', { name: 'Nada con estos filtros' })).toBeVisible()
  await page.goto('/candidato/por-completar')
  await expect(page.getByRole('heading', { name: 'Nada por completar' })).toBeVisible()
})

test('«Más tarde» la deja en Por completar, y desde ahí se postula una sola vez', async ({
  page,
  own,
}) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await page.goto(`/candidato/ofertas/${offer!.id}`)
  await button(page, 'Me interesa').click()
  await expect(title(page)).toHaveText('Sin preguntas')
  await button(page, 'Más tarde').click()

  await expect(title(page)).toHaveText('Por completar')
  await button(page, `Postular a Tapicera de ${COMPANY.name}`).click()
  await button(page, 'Siguiente').click()
  await goToConfirm(page)
  await button(page, 'Confirmar postulación').dblclick()
  await expect(title(page)).toHaveText('Postulación enviada')
  expect(await own.applicationsTo(offer!)).toHaveLength(1)

  await openWizard(page, offer!)
  await button(page, 'Siguiente').click()
  await goToConfirm(page)
  await button(page, 'Confirmar postulación').click()
  await expect(title(page)).toHaveText('Ya postulaste')
  expect(await own.applicationsTo(offer!)).toHaveLength(1)
})

test('sin perfil ni CV lleva a completarlos y vuelve a la postulación', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera', questions: QUESTIONS }])
  await own.signUp({ withProfile: false })
  await openWizard(page, offer!)
  await expect(title(page)).toHaveText('Antes de postular')
  await expect(page.getByRole('main')).toContainText('También te falta subir tu CV.')
  await page.getByRole('link', { name: 'Ir a Perfil' }).click()

  for (const [label, value] of [
    ['Nombre *', 'Rocío'],
    ['Apellido *', 'Paredes'],
    ['Teléfono', '+56 9 0000 0000'],
    ['Ciudad', 'Curicó'],
    ['País', 'Chile'],
    ['Profesión', 'Tapicera'],
  ] as const) {
    await page.getByLabel(label).fill(value)
  }
  await button(page, 'Guardar perfil').click()
  await expect(page.getByText('Para postular solo te falta subir tu CV.')).toBeVisible()
  const back = page.getByRole('link', { name: 'Seguir con tu postulación' })
  await expect(back).toHaveCount(0)
  await page.locator('input[type="file"][accept*="pdf"]').setInputFiles(RESUME_FILE)
  await expect(back).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
  await back.click()
  await expect(title(page)).toHaveText('Dos preguntas')
  await button(page, 'Más tarde').click()
  await expect(button(page, `Postular a Tapicera de ${COMPANY.name}`)).toBeVisible()
})

test('si la pausan mientras confirma, lo dice y no guarda nada', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await openWizard(page, offer!)
  await button(page, 'Siguiente').click()
  await goToConfirm(page)
  await own.pause(offer!)
  await button(page, 'Confirmar postulación').click()
  await expect(title(page)).toHaveText('Ya no está disponible')
  expect(await own.applicationsTo(offer!)).toEqual([])
})

test('con la red cortada avisa, y reintentar la envía', async ({ page, own }) => {
  const [offer] = await own.createOffers([{ title: 'Tapicera' }])
  await own.signUp({ isReady: true })
  await openWizard(page, offer!)
  await button(page, 'Siguiente').click()
  await goToConfirm(page)
  await page.route(APPLY, (route) => route.abort())
  const confirm = button(page, 'Confirmar postulación')
  await confirm.click()
  await expect(page.getByRole('alert')).toContainText('No pudimos enviar tu postulación.')
  await expect(confirm).toBeFocused()
  await page.unroute(APPLY)
  await confirm.press('Enter')
  await expect(title(page)).toHaveText('Postulación enviada')
  expect(await own.applicationsTo(offer!)).toHaveLength(1)
})
