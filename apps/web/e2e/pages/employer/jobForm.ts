import { randomUUID } from 'node:crypto'
import { expect, type Locator, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow, SEED_PASSWORD } from '../../support/auth'
import { test as offersTest } from '../candidate/offers'

const API_URL = 'http://localhost:3000/api/v1'
const JOBS_URL = `${API_URL}/employer/jobs`

export const NEW_JOB = '/empresa/ofertas/nueva'
export const EDIT_JOB = /\/empresa\/ofertas\/[\da-f-]{36}\/editar$/

export const PROFILE = {
  companyName: 'Panadería Tres Hornos',
  description: 'Pan de masa madre. Somos nueve personas.',
  city: 'San Fernando',
  country: 'Chile',
  contactEmail: 'personas@treshornos.example',
}

// What goes in each field, by its label. In a list, what the option says.
export type JobText = Record<string, string | boolean>

// Every field, in the order of the screen.
export function completeJob() {
  return {
    // Tells it from the offers of the seed and of any other run.
    'Título *': `Analista de datos ${randomUUID().slice(0, 8)}`,
    'Empresa *': 'Tres Hornos Colchagua',
    'Modalidad *': 'Híbrido',
    'Comuna *': "San Fernando, O'Higgins",
    'Contrato *': 'Plazo fijo',
    'Jornada *': 'Por turnos',
    'Categoría *': 'Tecnología y datos',
    'Sueldo desde': '1.200.000',
    Hasta: '1.500.000',
    Moneda: 'CLP',
    'Resumen *': 'Vas a ordenar los datos de las ventas.',
    'Años de experiencia *': '1 a 3 años',
    Estudios: 'Técnicos',
    'Otro idioma': 'Inglés',
    'Abierta a inclusión laboral': true,
    'Experiencia *': 'Un año con SQL.\nSe valora Python.',
    'Perfil *': 'Explicas lo técnico en simple.',
    'Funciones *': 'Preparar los reportes de cada semana.',
    'Qué ofrecemos': 'Pan todos los días.',
  }
}

export function requiredJob(): JobText {
  return Object.fromEntries(Object.entries(completeJob()).filter(([label]) => label.endsWith('*')))
}

export function field(page: Page, label: string) {
  return page.getByLabel(label, { exact: true })
}

export function button(scope: Page | Locator, name: string) {
  return scope.getByRole('button', { name, exact: true })
}

export function isList(control: Locator) {
  return control.evaluate((element) => element instanceof HTMLSelectElement)
}

export async function writeJob(page: Page, job: JobText) {
  for (const [label, value] of Object.entries(job)) {
    const control = field(page, label)
    if (typeof value === 'boolean') await control.setChecked(value)
    else if (await isList(control)) await control.selectOption(value)
    else await control.fill(value)
  }
}

export async function expectJob(page: Page, job: JobText) {
  for (const [label, value] of Object.entries(job)) {
    const control = field(page, label)
    if (typeof value === 'boolean') await expect(control).toBeChecked({ checked: value })
    else if (await isList(control))
      await expect(control.locator('option:checked')).toHaveText(value)
    else await expect(control).toHaveValue(value)
  }
}

export async function expectStatus(page: Page, status: string) {
  await expect(page.getByText(status, { exact: true })).toBeVisible()
}

// What a person would see wrong: a value cut by its field, or two texts one over the other.
export async function expectCleanLayout(page: Page) {
  await expectNoHorizontalOverflow(page)
  const problems = await page.evaluate(async () => {
    await document.fonts.ready
    const found: string[] = []
    const scope = document.querySelector('[role="dialog"]') ?? document.querySelector('main')!
    // What scrolls goes under a bar that sticks, as under the menu: it is measured where it rests.
    const bars = [...scope.querySelectorAll<HTMLElement>('*')].filter(
      (element) => getComputedStyle(element).position === 'sticky',
    )
    for (const bar of bars) bar.style.position = 'static'
    const texts = 'h1, h2, p, label, input, select, textarea, button, a'
    const boxes = [...scope.querySelectorAll<HTMLInputElement>(texts)].map((element) => {
      const name = element.labels?.[0]?.textContent ?? element.textContent
      const style = getComputedStyle(element)
      const { left, top, bottom, width } = element.getBoundingClientRect()
      const isInput = element.matches('input')
      const sticksOut = Math.max(0, element.scrollWidth - element.clientWidth)
      if (isInput && sticksOut > 1 && style.textOverflow !== 'ellipsis')
        found.push(`corta: ${name}`)
      // Without the padding, which in a field goes under the label and in a link is only for the
      // finger. In a textarea it counts, because the text scrolls over it.
      const inset = (side: string) =>
        element.matches('textarea') ? 0 : parseFloat(style.getPropertyValue(`padding-${side}`))
      return {
        element,
        name,
        left: left + inset('left'),
        right: left + width - inset('right') + (isInput ? 0 : sticksOut),
        top: top + inset('top'),
        bottom: bottom - inset('bottom'),
      }
    })
    for (const bar of bars) bar.style.position = ''
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        const isInside = a.element.contains(b.element)
        if (width > 1 && height > 1 && !isInside) found.push(`encimados: ${a.name} y ${b.name}`)
      }
    }
    return found
  })
  expect(problems).toEqual([])
}

interface Company {
  // Leaves the page in the session of a new company, with its profile complete. Gives its email.
  signUp: () => Promise<string>
  // The offers created from the page.
  created: Promise<{ id: string }>[]
}

export const test = offersTest.extend<{ company: Company }>({
  // Every candidate sees every active offer, so none is left behind, not even by a test that fails.
  company: async ({ page }, use) => {
    const created: Company['created'] = []
    let headers = {}
    page.on('response', (response) => {
      // Only the path: the page may call the API on its own address, as in the Docker image.
      const isJobs = new URL(response.url()).pathname === new URL(JOBS_URL).pathname
      const isCreation = isJobs && response.request().method() === 'POST'
      if (isCreation && response.ok()) created.push(response.json())
    })

    await use({
      created,
      signUp: async () => {
        // Shares its cookies with the page, so the next page.goto() is already signed in.
        const email = `e2e-${randomUUID()}@example.com`
        const registered = await page.request.post(`${API_URL}/auth/register`, {
          data: {
            email,
            password: SEED_PASSWORD,
            role: 'EMPLOYER',
          },
        })
        expect(registered.status()).toBe(201)
        const { accessToken } = await registered.json()
        headers = { Authorization: `Bearer ${accessToken}` }
        const saved = await page.request.put(`${API_URL}/employers/me`, { headers, data: PROFILE })
        expect(saved.ok()).toBe(true)
        return email
      },
    })

    for (const { id } of await Promise.all(created)) {
      const deleted = await page.request.delete(`${JOBS_URL}/${id}`, { headers })
      // A 404 when the test already deleted it.
      expect([204, 404]).toContain(deleted.status())
    }
  },
})
