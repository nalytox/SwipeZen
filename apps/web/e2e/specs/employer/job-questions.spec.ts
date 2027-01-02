import { expect, type APIRequestContext, type Page } from '@playwright/test'
import type { JobOfferForEmployer } from '@swipzen/shared/employer'
import { SEED_PASSWORD } from '../../support/auth'
import { setTextSize } from '../../support/textSize'
import {
  button,
  EDIT_JOB,
  expectCleanLayout,
  expectStatus,
  field,
  NEW_JOB,
  requiredJob,
  test,
  writeJob,
} from '../../pages/employer/jobForm'

const API_URL = 'http://localhost:3000/api/v1'

const LOCKED = 'Ya recibiste postulaciones, así que las preguntas no se pueden cambiar.'
const LOCKED_EMPTY = 'Ya recibiste postulaciones, así que no puedes agregar preguntas.'
const LOST =
  'Lo que escribiste en las preguntas de tu oferta no se guardó: ya recibiste una postulación.'
const KEPT = 'Guardamos lo demás.'

interface Question {
  text: string
  isRequired: boolean
}

const WOOD = { text: '¿Trabajas con madera nativa?', isRequired: true }
const TRAVEL = { text: '¿Puedes viajar?', isRequired: false }

const questionField = (page: Page, n: number) => field(page, `Pregunta ${n} *`)
const requiredBox = (page: Page, n: number) =>
  page
    .getByRole('group', { name: `Pregunta ${n}`, exact: true })
    .getByRole('checkbox', { name: 'Respuesta obligatoria' })
const questionFields = (page: Page) => page.getByLabel(/^Pregunta \d+ \*$/)
const addButton = (page: Page) => button(page, 'Agregar pregunta')
const editorButtons = (page: Page) =>
  page.getByRole('button', { name: /^(Agregar pregunta|(Subir|Bajar|Quitar) pregunta \d+)$/ })
const titleOf = (page: Page) => page.getByRole('heading', { level: 1 })

// The editor ignores a second pointer click for a moment, so a double click does not act twice.
const pauseBetweenClicks = (page: Page) => page.waitForTimeout(600)

async function writeQuestions(page: Page, questions: Question[]) {
  for (const [index, { text, isRequired }] of questions.entries()) {
    await addButton(page).click()
    await questionField(page, index + 1).fill(text)
    await requiredBox(page, index + 1).setChecked(isRequired)
  }
}

async function expectQuestions(page: Page, questions: Question[]) {
  await expect(questionFields(page)).toHaveCount(questions.length)
  for (const [index, { text, isRequired }] of questions.entries()) {
    await expect(questionField(page, index + 1)).toHaveValue(text)
    await expect(requiredBox(page, index + 1)).toBeChecked({ checked: isRequired })
  }
}

async function expectLocked(page: Page, questions: Question[]) {
  await expect(page.getByText(LOCKED, { exact: true })).toBeVisible()
  const items = page.getByRole('listitem').filter({ hasText: /Respuesta (obligatoria|opcional)$/ })
  await expect(items).toHaveCount(questions.length)
  for (const [index, { text, isRequired }] of questions.entries()) {
    await expect(items.nth(index).getByRole('paragraph')).toHaveText([
      text,
      `Respuesta ${isRequired ? 'obligatoria' : 'opcional'}`,
    ])
  }
  await expect(questionFields(page)).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Respuesta obligatoria' })).toHaveCount(0)
  await expect(editorButtons(page)).toHaveCount(0)
}

// Through the screen, so the company fixture deletes the offer afterwards.
async function publishOffer(page: Page, questions: Question[]) {
  const job = requiredJob()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await writeQuestions(page, questions)
  const saved = questions.length
    ? page.waitForResponse(
        (response) =>
          response.url().endsWith('/questions') && response.request().method() === 'PUT',
      )
    : null
  await button(page, 'Publicar').click()
  const stored: JobOfferForEmployer['questions'] = saved
    ? (await (await saved).json()).questions
    : []
  await expectStatus(page, 'Activa.')
  const id = new URL(page.url()).pathname.split('/').at(-2)!
  return { id, title: job['Título *'] as string, questions: stored }
}

// The access token outlives the cookie, which the next account of the page takes over.
async function tokenOfPage(page: Page): Promise<string> {
  const response = await page.request.post(`${API_URL}/auth/refresh`, { data: {} })
  expect(response.status()).toBe(200)
  return (await response.json()).accessToken
}

async function applyByApi(
  request: APIRequestContext,
  token: string,
  offer: { id: string; questions: { id: string }[] },
) {
  const response = await request.post(`${API_URL}/applications`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jobOfferId: offer.id,
      answers: offer.questions.map(({ id }) => ({ questionId: id, answer: true })),
      coverLetter: null,
    },
  })
  expect(response.status()).toBe(201)
}

async function answer(page: Page, question: string, value: 'Sí' | 'No') {
  await page.getByRole('group', { name: question }).getByText(value, { exact: true }).click()
}

async function goToConfirm(page: Page) {
  for (const next of [
    'Revisa tus respuestas',
    'Carta de interés',
    'Resumen',
    'Confirma tu postulación',
  ]) {
    await button(page, 'Siguiente').click()
    await expect(titleOf(page)).toHaveText(next)
  }
}

test('la empresa arma sus preguntas en la pantalla y quien postula las ve en ese orden', async ({
  page,
  company,
  own,
}) => {
  const [a, b, c, d] = [
    '¿Tienes licencia de conducir?',
    '¿Sabes usar un torno?',
    '¿Puedes trabajar los sábados?',
    '¿Vives cerca del taller?',
  ] as const
  const required = (text: string) => ({ text, isRequired: true })
  const optional = { text: c, isRequired: false }
  const job = requiredJob()

  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, job)
  await writeQuestions(page, [required(a), required(b), optional, required(d)])
  await button(page, 'Subir pregunta 3').click()
  await expectQuestions(page, [required(a), optional, required(b), required(d)])
  await pauseBetweenClicks(page)
  await button(page, 'Bajar pregunta 1').click()
  await expectQuestions(page, [optional, required(a), required(b), required(d)])
  await pauseBetweenClicks(page)
  await button(page, 'Quitar pregunta 3').click()
  const kept = [optional, required(a), required(d)]
  await expectQuestions(page, kept)
  await expectCleanLayout(page)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  await expect(page).toHaveURL(EDIT_JOB)
  const id = new URL(page.url()).pathname.split('/').at(-2)!

  await page.reload()
  await expectStatus(page, 'Activa.')
  await expectQuestions(page, kept)

  await own.signUp({ isReady: true })
  await page.goto(`/candidato/ofertas/${id}/postular`)
  await expect(titleOf(page)).toHaveText('Tres preguntas')
  await expect(page.getByRole('main').locator('legend')).toHaveText([`${c} (opcional)`, a, d])
  await answer(page, a, 'Sí')
  await expect(button(page, 'Te falta una respuesta')).toBeVisible()
  await button(page, 'Te falta una respuesta').click()
  await expect(titleOf(page)).toHaveText('Tres preguntas')
  await expect(page.getByText('Responde esta pregunta para continuar.')).toHaveCount(1)
  await answer(page, d, 'No')
  await goToConfirm(page)
  await button(page, 'Confirmar postulación').click()
  await expect(titleOf(page)).toHaveText('Postulación enviada')
  const applications = await own.applicationsTo({ id, title: job['Título *'] as string })
  expect(applications.map(({ answers }) => answers)).toEqual([
    [
      { text: a, answer: true },
      { text: d, answer: false },
    ],
  ])
})

test('con el teclado se agregan, se mueven y se quitan sin perder el foco', async ({
  page,
  company,
}) => {
  const [a, b, c] = ['¿Primera?', '¿Segunda?', '¿Tercera?'] as const
  const required = (text: string) => ({ text, isRequired: true })
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key)
  }
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, requiredJob())
  await field(page, 'Abierta a inclusión laboral').focus()

  await press('Tab')
  await expect(addButton(page)).toBeFocused()
  await press('Enter')
  await expect(questionField(page, 1)).toBeFocused()
  await page.keyboard.type(a)
  await press('Tab', 'Space')
  await expect(requiredBox(page, 1)).not.toBeChecked()
  await press('Space')
  await expect(requiredBox(page, 1)).toBeChecked()
  await press('Tab')
  await expect(button(page, 'Quitar pregunta 1')).toBeFocused()
  await press('Tab')
  await expect(addButton(page)).toBeFocused()
  await press('Space')
  await expect(questionField(page, 2)).toBeFocused()
  await page.keyboard.type(b)
  // Checkbox, "Subir" (the last one cannot go down), "Quitar" and the add button.
  await press('Tab', 'Tab', 'Tab', 'Tab')
  await expect(addButton(page)).toBeFocused()
  await press('Enter')
  await expect(questionField(page, 3)).toBeFocused()
  await page.keyboard.type(c)
  await press('Tab', 'Tab')
  await expect(button(page, 'Subir pregunta 3')).toBeFocused()

  await press('Enter')
  await expectQuestions(page, [a, c, b].map(required))
  await expect(button(page, 'Subir pregunta 2')).toBeFocused()
  await press('Space')
  await expectQuestions(page, [c, a, b].map(required))
  await expect(button(page, 'Bajar pregunta 1')).toBeFocused()
  await press('Enter')
  await expectQuestions(page, [a, c, b].map(required))
  await expect(button(page, 'Bajar pregunta 2')).toBeFocused()
  await press('Space')
  await expectQuestions(page, [a, b, c].map(required))
  await expect(button(page, 'Subir pregunta 3')).toBeFocused()

  await press('Tab')
  await expect(button(page, 'Quitar pregunta 3')).toBeFocused()
  await press('Enter')
  await expectQuestions(page, [a, b].map(required))
  await expect(button(page, 'Quitar pregunta 2')).toBeFocused()
  await press('Tab')
  await expect(addButton(page)).toBeFocused()

  // The four texts of the description come between the questions and the buttons.
  await press('Tab', 'Tab', 'Tab', 'Tab', 'Tab')
  await expect(button(page, 'Borrador')).toBeFocused()
  await press('Enter')
  await expect(page.getByText('Guardamos el borrador.')).toBeVisible()
  await page.reload()
  await expectQuestions(page, [a, b].map(required))
})

for (const questions of [[WOOD, TRAVEL], []]) {
  const name = questions.length ? 'las preguntas se leen y no se cambian' : 'no se pueden agregar'

  test(`con una postulación ${name}, y el resto se sigue guardando`, async ({
    page,
    request,
    company,
    own,
  }) => {
    await own.signUp({ isReady: true })
    const candidate = await tokenOfPage(page)
    await company.signUp()
    const offer = await publishOffer(page, questions)
    await applyByApi(request, candidate, offer)

    const expectBlocked = async () => {
      if (questions.length) return expectLocked(page, questions)
      await expect(page.getByText(LOCKED_EMPTY, { exact: true })).toBeVisible()
      await expect(questionFields(page)).toHaveCount(0)
      await expect(editorButtons(page)).toHaveCount(0)
    }
    await page.reload()
    await expectBlocked()
    await expectCleanLayout(page)

    let questionRequests = 0
    page.on('request', (sent) => {
      if (sent.url().endsWith('/questions')) questionRequests++
    })
    const title = `${offer.title} y ventas`
    await field(page, 'Título *').fill(title)
    await button(page, 'Guardar cambios').click()
    await expect(page.getByText('Guardamos los cambios.')).toBeVisible()
    expect(questionRequests).toBe(0)
    await page.reload()
    await expect(field(page, 'Título *')).toHaveValue(title)
    await expectBlocked()
  })
}

test('si alguien postula con el formulario abierto, avisa y las preguntas quedan como estaban', async ({
  page,
  request,
  company,
  own,
}) => {
  await own.signUp({ isReady: true })
  const candidate = await tokenOfPage(page)
  await company.signUp()
  const offer = await publishOffer(page, [WOOD, TRAVEL])

  const title = `${offer.title} y ventas`
  await field(page, 'Título *').fill(title)
  await questionField(page, 1).fill('¿Trabajas con madera importada?')
  await applyByApi(request, candidate, offer)
  await button(page, 'Guardar cambios').click()

  for (const notice of [LOST, KEPT]) {
    await expect(page.getByText(notice, { exact: true })).toBeInViewport({ ratio: 1 })
  }
  await expectLocked(page, [WOOD, TRAVEL])
  await expect(field(page, 'Título *')).toHaveValue(title)
  await expectCleanLayout(page)

  await page.reload()
  await expect(field(page, 'Título *')).toHaveValue(title)
  await expectLocked(page, [WOOD, TRAVEL])
})

test('si cambian las preguntas antes de enviar, quien postula responde las nuevas', async ({
  page,
  request,
  company,
  own,
}) => {
  const email = await company.signUp()
  const offer = await publishOffer(page, [WOOD, TRAVEL])
  const login = await request.post(`${API_URL}/auth/login`, {
    data: { email, password: SEED_PASSWORD },
  })
  expect(login.status()).toBe(200)
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` }

  await own.signUp({ isReady: true })
  await page.goto(`/candidato/ofertas/${offer.id}/postular`)
  await answer(page, WOOD.text, 'Sí')
  await goToConfirm(page)

  const changed = ['¿Trabajas con metal?', '¿Tienes herramientas propias?'] as const
  const replaced = await request.put(`${API_URL}/employer/jobs/${offer.id}/questions`, {
    headers,
    data: { questions: changed.map((text) => ({ text, isRequired: true })) },
  })
  expect(replaced.status()).toBe(200)
  await button(page, 'Confirmar postulación').click()

  await expect(
    page.getByText('La empresa cambió las preguntas. Revisa tus respuestas.'),
  ).toBeVisible()
  await expect(page.getByRole('main').locator('legend')).toHaveText([...changed])
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  expect(await own.applicationsTo(offer)).toEqual([])

  await answer(page, changed[0], 'No')
  await answer(page, changed[1], 'Sí')
  await goToConfirm(page)
  await button(page, 'Confirmar postulación').click()
  await expect(titleOf(page)).toHaveText('Postulación enviada')
  expect((await own.applicationsTo(offer)).map(({ answers }) => answers)).toEqual([
    [
      { text: changed[0], answer: false },
      { text: changed[1], answer: true },
    ],
  ])
})

test('una pregunta vacía no deja guardar, lleva el foco a ella y al completarla se guarda', async ({
  page,
  company,
}) => {
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, requiredJob())
  await writeQuestions(page, [WOOD, { text: '   ', isRequired: false }])
  await button(page, 'Publicar').click()

  await expect(questionField(page, 2)).toBeFocused()
  await expect(questionField(page, 2)).toBeInViewport()
  await expect(questionField(page, 2)).toHaveAttribute('aria-invalid', 'true')
  await expect(questionField(page, 2)).toHaveAccessibleDescription('Este campo es obligatorio.')
  await expect(questionField(page, 1)).not.toHaveAttribute('aria-invalid', 'true')
  await expectCleanLayout(page)
  await expect(page).toHaveURL(NEW_JOB)
  expect(company.created).toHaveLength(0)

  await questionField(page, 2).fill(TRAVEL.text)
  await button(page, 'Publicar').click()
  await expectStatus(page, 'Activa.')
  await expect(page.getByText('Este campo es obligatorio.')).toHaveCount(0)
  await page.reload()
  await expectStatus(page, 'Activa.')
  await expectQuestions(page, [WOOD, TRAVEL])
})

test('con diez preguntas no se puede agregar otra, hasta quitar una', async ({ page, company }) => {
  await company.signUp()
  await page.goto(NEW_JOB)
  await writeJob(page, requiredJob())
  const questions = Array.from({ length: 10 }, (_, index) => ({
    text: `¿Pregunta número ${index + 1}?`,
    isRequired: true,
  }))
  await writeQuestions(page, questions)
  await expect(addButton(page)).toBeDisabled()

  await button(page, 'Quitar pregunta 4').click()
  await expect(addButton(page)).toBeEnabled()
  await expect(button(page, 'Quitar pregunta 4')).toBeFocused()
  await addButton(page).click()
  await questionField(page, 10).fill('¿La última?')
  await expect(addButton(page)).toBeDisabled()

  await button(page, 'Borrador').click()
  await expect(page.getByText('Guardamos el borrador.')).toBeVisible()
  await page.reload()
  await expectQuestions(page, [
    ...questions.filter((_, index) => index !== 3),
    { text: '¿La última?', isRequired: true },
  ])
  await expect(addButton(page)).toBeDisabled()
})

const LONG_QUESTION = `${'¿Tienes experiencia demostrable en mantenimiento electromecánico y automatización? '
  .repeat(3)
  .slice(0, 199)}?`

// Every line of text, inside the screen and inside whatever clips it.
async function expectNothingCut(page: Page) {
  const cut = await page.evaluate(async () => {
    await document.fonts.ready
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement!
      if (!node.textContent!.trim() || parent.closest('.sr-only, option, textarea')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const line of range.getClientRects()) {
        let { left, right } = { left: 0, right: document.documentElement.clientWidth }
        for (let box: Element | null = parent; box; box = box.parentElement) {
          if (getComputedStyle(box).overflowX === 'visible') continue
          const limits = box.getBoundingClientRect()
          left = Math.max(left, limits.left)
          right = Math.min(right, limits.right)
        }
        if (line.width > 0 && (line.left < left - 1 || line.right > right + 1))
          found.push(node.textContent!.trim())
      }
    }
    return found
  })
  expect(cut).toEqual([])
}

async function expectReadableWithoutScrolling(page: Page, n: number) {
  await expect
    .poll(() => questionField(page, n).evaluate((area) => area.scrollHeight - area.clientHeight))
    .toBeLessThanOrEqual(1)
}

for (const percent of [100, 200]) {
  test(`a 320×568 y con la letra al ${percent} %, una pregunta de 200 caracteres se lee entera`, async ({
    page,
    request,
    company,
    own,
  }) => {
    expect(LONG_QUESTION).toHaveLength(200)
    await setTextSize(page, percent)
    await page.setViewportSize({ width: 320, height: 568 })
    const check = async () => {
      await expectCleanLayout(page)
      await expectNothingCut(page)
    }
    const long = { text: LONG_QUESTION, isRequired: true }
    await own.signUp({ isReady: true })
    const candidate = await tokenOfPage(page)

    await company.signUp()
    await page.goto(NEW_JOB)
    await check()
    const offer = await publishOffer(page, [long, TRAVEL, long])
    await page.reload()
    await expectQuestions(page, [long, TRAVEL, long])
    await expectReadableWithoutScrolling(page, 1)
    await expectReadableWithoutScrolling(page, 3)
    await check()

    await questionField(page, 2).fill('')
    await button(page, 'Guardar cambios').click()
    await expect(questionField(page, 2)).toBeFocused()
    await check()
    await questionField(page, 2).fill(TRAVEL.text)

    await applyByApi(request, candidate, offer)
    await page.reload()
    await expectLocked(page, [long, TRAVEL, long])
    await check()

    await own.signUp({ isReady: true })
    await page.goto(`/candidato/ofertas/${offer.id}/postular`)
    await expect(titleOf(page)).toHaveText('Tres preguntas')
    await check()
  })
}
