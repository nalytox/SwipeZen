import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAs, menu, register, SEED_CANDIDATE } from '../support/auth'
import { decide } from '../support/deck'
import { setTextSize } from '../support/textSize'

const SIZES = [
  { width: 375, height: 812, percent: 100 },
  { width: 320, height: 568, percent: 100 },
  { width: 375, height: 812, percent: 200 },
  { width: 320, height: 568, percent: 200 },
]

// The words that go on in the next line, in what a select shows.
function brokenWords(select: Locator) {
  return select.locator('xpath=..').evaluate((field) => {
    const text = field.querySelector('[aria-hidden] ')!.firstChild!
    return [...text.textContent!.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
      const range = document.createRange()
      range.setStart(text, index)
      range.setEnd(text, index + word.length)
      return range.getClientRects().length > 1 ? [word] : []
    })
  })
}

async function openFilters(page: Page) {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await page.goto('/candidato?filtros=1')
}

for (const { width, height, percent } of SIZES) {
  test(`en ${width}×${height} al ${percent} % lo elegido en una lista se lee entero`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Son medidas de teléfono')
    await page.setViewportSize({ width, height })
    await setTextSize(page, percent)
    await openFilters(page)

    for (const [label, option] of [
      ['Contrato', 'Por obra o faena'],
      ['Estudios', 'Universitarios'],
      ['Área', 'Administración y finanzas'],
    ] as const) {
      const select = page.getByLabel(label, { exact: true })
      await select.selectOption(option)
      const field = select.locator('xpath=..')
      const shown = field.getByText(option).filter({ visible: true }).first()
      await expect(shown).toBeVisible()
      expect(await brokenWords(select), option).toEqual([])
      const arrow = (await field.locator('svg').boundingBox())!
      const textRight = await field.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element.querySelector('span')!)
        return range.getBoundingClientRect().right
      })
      expect(textRight, option).toBeLessThanOrEqual(arrow.x)
    }
  })
}

test('con la letra al 200 % el texto largo no se encima con su ayuda', async ({ page }) => {
  await setTextSize(page, 200)
  await register(page, /Busco empleo/)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await page.goto('/candidato/perfil')

  const bio = page.getByLabel('Sobre ti')
  await bio.fill('Una línea para llenar el campo.\n'.repeat(12))
  const hint = page.getByText('Qué sabes hacer y qué buscas.')
  const box = (await bio.boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual((await hint.boundingBox())!.y)
})

test('un aviso no tapa el menú ni bloquea sus clics', async ({ page }) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(page.getByRole('group', { name: 'Ofertas: tarjeta actual' })).toBeVisible()
  // Nothing is saved: the decision never reaches the API.
  await page.route('**/feed/jobs/*/swipe', (route) => route.abort())
  await decide(page, 'Descartar')

  const notice = page.getByText(/se guardó tu decisión/).locator('..')
  await expect(notice).toBeVisible()
  const toast = (await notice.boundingBox())!
  const bar = (await menu(page, 'Candidato').boundingBox())!
  const isApart = toast.y >= bar.y + bar.height || toast.y + toast.height <= bar.y
  expect(isApart).toBe(true)
  await menu(page, 'Candidato').getByRole('link', { name: 'Matches' }).click({ timeout: 2000 })
  await expect(page).toHaveURL('/candidato/matches')
})

test('al llegar con Tab, el texto largo no queda bajo el menú', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'En escritorio el menú va al costado')
  await register(page, /Busco empleo/)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await page.goto('/candidato/perfil')

  const bio = page.getByLabel('Sobre ti')
  await page.getByLabel('Nombre *').focus()
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab')
    if (await bio.evaluate((field) => field === document.activeElement)) break
  }
  await expect(bio).toBeFocused()
  const { y: menuTop } = (await menu(page, 'Candidato').boundingBox())!
  await expect
    .poll(async () => {
      const { y, height } = (await bio.boundingBox())!
      return y + height
    })
    .toBeLessThanOrEqual(menuTop)
})

test('con contraste forzado se ve qué está elegido', async ({ page }) => {
  // The browser drops the backgrounds, so both states must not look the same without focus nor hover.
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark', reducedMotion: 'reduce' })
  const look = async (target: Locator) => {
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await page.mouse.move(0, 0)
    return target.evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element)
      return `${color} / ${backgroundColor}`
    })
  }

  await page.goto('/registro')
  const role = page.getByText('Busco empleo', { exact: true })
  const notChosen = await look(role)
  await role.click()
  await expect.poll(() => look(role)).not.toBe(notChosen)

  // What is chosen also keeps an outline that can be seen on a dark page.
  await page.getByRole('radio', { name: 'Busco talento' }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('radio', { name: 'Busco empleo' })).toBeFocused()
  await expect(role).toHaveCSS('outline-style', 'solid')
  await expect(role).toHaveCSS('outline-color', 'rgb(255, 255, 255)')

  await openFilters(page)
  const toggle = page.getByRole('button', { name: 'Con sueldo publicado' })
  const off = await look(toggle)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => look(toggle)).not.toBe(off)
})

test('con contraste forzado, el menú de un teléfono dice en qué pantalla se está', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ forcedColors: 'active' })
  await loginAs(page, SEED_CANDIDATE)
  const entry = (name: string) => menu(page, 'Candidato').getByRole('link', { name })
  await expect(entry('Explorar')).toHaveCSS('text-decoration-line', 'underline')
  await expect(entry('Perfil')).toHaveCSS('text-decoration-line', 'none')
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(entry('Explorar')).toHaveCSS('text-decoration-line', 'none')
})
