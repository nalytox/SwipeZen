import { expect, test, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow } from '../../support/auth'
import { decide, letCardSettle } from '../../support/deck'
import { centerOf, mouseDrag, touchDrag } from '../../support/drag'
import { setTextSize } from '../../support/textSize'

const TITLES = [
  'Desarrolladora o desarrollador frontend Vue',
  'Analista de datos junior',
  'Diseñadora o diseñador UX',
  'Ejecutiva o ejecutivo de atención al cliente',
  'Técnica o técnico en mantenimiento eléctrico',
]

function topCard(page: Page) {
  return page.locator('[data-swipe-card]')
}

async function expectTopCard(page: Page, title: string) {
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(title)
}

const button = (page: Page, name: 'Me interesa' | 'Descartar') =>
  page.getByRole('button', { name, exact: true })

function likedCounter(page: Page) {
  return page.getByText(/Te interesan: \d+/)
}

test('la demo responde al teclado, los botones y el arrastre hasta vaciarse', async ({
  page,
}, testInfo) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')

  await topCard(page).focus()
  await page.keyboard.press('ArrowLeft')
  await expectTopCard(page, TITLES[1]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')

  await decide(page, 'Me interesa')
  await expectTopCard(page, TITLES[2]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 1')

  await mouseDrag(page, topCard(page), 160)
  await expectTopCard(page, TITLES[3]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 2')

  if (testInfo.project.name === 'mobile') {
    await touchDrag(topCard(page), 160)
  } else {
    await topCard(page).focus()
    await page.keyboard.press('ArrowRight')
  }
  await expectTopCard(page, TITLES[4]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 3')

  await decide(page, 'Descartar')
  await expect(page.getByText('Por ahora es todo')).toBeVisible()
  await expect(topCard(page)).toHaveCount(0)
  await expect(likedCounter(page)).toHaveText('Te interesan: 3')

  await decide(page, 'Volver a empezar')
  await expectTopCard(page, TITLES[0]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')
  await expect(topCard(page)).toBeFocused()
})

test('un arrastre bajo el umbral devuelve la tarjeta sin decidir', async ({ page }, testInfo) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)

  if (testInfo.project.name === 'mobile') {
    await touchDrag(topCard(page), 60)
  } else {
    await mouseDrag(page, topCard(page), 60)
  }

  await expect(topCard(page)).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  await expectTopCard(page, TITLES[0]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')
})

test('la tarjeta y las dos mitades miden lo de la lámina, y nada se desborda', async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile'
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  const { width } = page.viewportSize()!

  const card = (await topCard(page).boundingBox())!
  const half = (await topCard(page).locator('[data-half]').boundingBox())!
  const accept = (await button(page, 'Me interesa').boundingBox())!
  const reject = (await button(page, 'Descartar').boundingBox())!

  expect([card.width, card.height]).toEqual(isMobile ? [343, 536] : [456, 498])
  for (const { width, height } of [half, accept]) {
    expect([width, height]).toEqual(isMobile ? [152, 76] : [176, 88])
  }
  expect(accept.x - half.x).toBe(isMobile ? 100 : 110)
  for (const box of [card, accept, reject]) {
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
  }
  // The cut between the halves.
  expect(accept.y - (card.y + card.height)).toBeCloseTo(4, 1)
  await expectNoHorizontalOverflow(page)
})

test('a los 92 px la tarjeta salta al calce y las mitades coinciden', async ({ page }) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  const half = topCard(page).locator('[data-half]')
  const start = await centerOf(topCard(page))
  const target = await centerOf(button(page, 'Me interesa'))
  const distance = async () => Math.abs((await centerOf(half)).x - target.x)

  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 91, start.y, { steps: 5 })
  expect((await centerOf(topCard(page))).x).toBeCloseTo(start.x + 91, 0)
  await expect(half).toHaveCSS('background-color', 'rgb(255, 255, 255)')

  await page.mouse.move(start.x + 92, start.y)
  await expect.poll(distance).toBeLessThanOrEqual(1)
  await expect(half).toHaveCSS('background-color', 'rgb(28, 18, 48)')
  await page.mouse.move(start.x + 180, start.y, { steps: 5 })
  expect(await distance()).toBeLessThanOrEqual(1)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')

  await page.mouse.up()
  await expect(likedCounter(page)).toHaveText('Te interesan: 1')
  await expectTopCard(page, TITLES[1]!)
})

test('hacia la izquierda, «Descartar» se subraya cuando soltar ya decide', async ({ page }) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  const { x, y } = await centerOf(topCard(page))

  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 91, y, { steps: 5 })
  await expect(button(page, 'Descartar')).toHaveCSS('text-decoration-line', 'none')
  await page.mouse.move(x - 92, y)
  await expect(button(page, 'Descartar')).toHaveCSS('text-decoration-line', 'underline')

  await page.mouse.up()
  await expectTopCard(page, TITLES[1]!)
  await expect(likedCounter(page)).toHaveText('Te interesan: 0')
})

// The longest title the API takes.
const LONG_TITLE =
  'Encargada o encargado de coordinación territorial y seguimiento de proyectos comunitarios de la zona sur y centro sur...'

const LONG_COMPANY = 'Cooperativa Agrícola y Vitivinícola del Valle de Colchagua Limitada'
const LONG_PLACE = 'San Vicente de Tagua Tagua, Región del Libertador General Bernardo O’Higgins'

// What the person would see wrong: a broken word, a line cut in half or text over the half circle.
function problemsIn(page: Page) {
  return topCard(page).evaluate((card) => {
    const title = card.querySelector('h2')!
    const text = document.createTreeWalker(title, NodeFilter.SHOW_TEXT).nextNode()!
    const problems: string[] = []
    for (const { 0: word, index } of text.textContent!.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(text, index)
      range.setEnd(text, index + word.length)
      if (range.getClientRects().length > 1) problems.push(`palabra cortada: ${word}`)
    }
    if (title.scrollWidth > title.clientWidth) problems.push('el cargo se sale')

    const half = card.querySelector('[data-half]')!.getBoundingClientRect()
    for (const line of card.querySelectorAll('p')) {
      const { bottom, height } = line.getBoundingClientRect()
      const lines = height / parseFloat(getComputedStyle(line).lineHeight)
      if (Math.abs(lines - Math.round(lines)) > 0.05) problems.push(`línea a medias: ${lines}`)
      if (height > 0 && bottom > half.top) problems.push(`sobre el círculo: ${line.textContent}`)
    }
    return problems
  })
}

for (const [width, height] of [
  [375, 667],
  [360, 640],
  [320, 568],
] as const) {
  test(`en ${width}×${height} ningún cargo ni lugar empuja los botones o se corta`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await page.route('**/demoOffers.ts*', async (route) => {
      const response = await route.fetch()
      const body = (await response.text())
        .replace(TITLES[1]!, LONG_TITLE)
        .replace('Faro Austral Logística', LONG_COMPANY)
        .replace('Puerto Lumen', LONG_PLACE)
      await route.fulfill({ response, body })
    })
    await page.goto('/demo/explorar')

    for (const title of [TITLES[0]!, LONG_TITLE, ...TITLES.slice(2)]) {
      await expectTopCard(page, title)
      expect(await problemsIn(page), title).toEqual([])
      for (const name of ['Descartar', 'Me interesa'] as const) {
        const box = (await button(page, name).boundingBox())!
        // In the app the menu takes the last 78 px, and the demo leaves the same room.
        expect(box.y + box.height, `${name}: ${title}`).toBeLessThanOrEqual(height - 78)
      }
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
      await decide(page, 'Descartar')
    }
  })
}

test('un doble clic lento en «Descartar» no descarta también la siguiente', async ({ page }) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)

  // Inside the page, so the time between the clicks does not depend on the test runner.
  const between = await page.evaluate(async () => {
    const press = () => document.querySelector<HTMLElement>('[data-decision="reject"]')!.click()
    press()
    await new Promise((resolve) => setTimeout(resolve, 350))
    const title = document.querySelector('[data-swipe-card] h2')!.textContent
    press()
    return title
  })
  // The second click did fall on the next card.
  expect(between).toBe(TITLES[1])

  // Past the exit of a card.
  await letCardSettle(page)
  await expectTopCard(page, TITLES[1]!)
  await decide(page, 'Descartar')
  await expectTopCard(page, TITLES[2]!)
})

test('en un teléfono bajo el cargo baja solo hasta donde cabe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/demo/explorar')
  const title = page.getByRole('heading', { level: 2 })

  await expectTopCard(page, TITLES[0]!)
  await decide(page, 'Descartar')
  await expectTopCard(page, TITLES[1]!)
  await expect(title).toHaveCSS('font-size', '38px')

  await page.setViewportSize({ width: 375, height: 812 })
  await expect(title).toHaveCSS('font-size', '46px')
})

for (const percent of [150, 200]) {
  for (const [width, height] of [
    [375, 812],
    [360, 640],
    [320, 568],
  ] as const) {
    test(`en ${width}×${height} con la letra al ${percent} % los dos botones están siempre a la vista`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'Es la medida de un teléfono')
      await page.setViewportSize({ width, height })
      await setTextSize(page, percent)
      await page.goto('/demo/explorar')
      await expectTopCard(page, TITLES[0]!)

      let top: number = height
      for (const name of ['Descartar', 'Me interesa'] as const) {
        const box = (await button(page, name).boundingBox())!
        expect(box.y + box.height, name).toBeLessThanOrEqual(height - 78)
        top = Math.min(top, box.y)
      }
      // They leave at least half of the screen to read.
      expect(top).toBeGreaterThan(height / 2)
    })
  }
}

test('un apellido o cargo de una sola palabra larguísima no baja de 16 px', async ({ page }) => {
  const title = 'Otorrinolaringólogo-Fonoaudiólogo'
  await page.setViewportSize({ width: 320, height: 568 })
  await setTextSize(page, 200)
  await page.route('**/demoOffers.ts*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace(TITLES[0]!, title) })
  })
  await page.goto('/demo/explorar')
  await expectTopCard(page, title)

  await expect(page.getByRole('heading', { level: 2 })).toHaveCSS('font-size', '16px')
  await expectNoHorizontalOverflow(page)
})

test('con el foco, los botones pasan sobre el menú, que cortaría su contorno', async ({ page }) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  await button(page, 'Descartar').focus()
  await page.keyboard.press('Tab')

  await expect(button(page, 'Me interesa')).toBeFocused()
  // The menu has z-30.
  await expect(button(page, 'Me interesa').locator('..')).toHaveCSS('z-index', '40')
})

for (const percent of [150, 200]) {
  test(`con la letra al ${percent} % van los dos botones de un bloque, sin medio círculo`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'En escritorio las mitades siguen cabiendo')
    await setTextSize(page, percent)
    await page.goto('/demo/explorar')
    await expectTopCard(page, TITLES[0]!)

    await expect(topCard(page).locator('[data-half]')).toBeHidden()
    await expectNoHorizontalOverflow(page)
    await decide(page, 'Me interesa')
    await expectTopCard(page, TITLES[1]!)
    await decide(page, 'Descartar')
    await expectTopCard(page, TITLES[2]!)
    await expect(likedCounter(page)).toHaveText('Te interesan: 1')
  })
}

test('con movimiento reducido la siguiente tarjeta aparece de inmediato', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)

  const next = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[data-decision="accept"]')!.click()
    await new Promise(requestAnimationFrame)
    const card = document.querySelector('[data-swipe-card]')!
    return { title: card.querySelector('h2')!.textContent, opacity: getComputedStyle(card).opacity }
  })

  expect(next).toEqual({ title: TITLES[1], opacity: '1' })
})

// The demo card has no links of its own, and only a real browser retargets clicks on capture.
async function addLinkToTopCard(page: Page) {
  await topCard(page).evaluate((card) => {
    const link = document.createElement('a')
    link.href = '#detalle'
    link.textContent = 'Ver detalle'
    link.style.cssText = 'position:absolute;left:40%;top:50%;padding:12px'
    card.append(link)
  })
  return page.getByRole('link', { name: 'Ver detalle' })
}

test('un enlace dentro de la tarjeta recibe el clic', async ({ page }) => {
  await page.goto('/demo/explorar')
  const link = await addLinkToTopCard(page)

  await link.click()

  await expect(page).toHaveURL(/#detalle$/)
  await expectTopCard(page, TITLES[0]!)
})

test('un arrastre que parte sobre un enlace hace swipe sin abrirlo', async ({ page }) => {
  await page.goto('/demo/explorar')
  const link = await addLinkToTopCard(page)

  await mouseDrag(page, link, 160)

  await expectTopCard(page, TITLES[1]!)
  await expect(page).not.toHaveURL(/#detalle$/)
})

for (const key of ['ArrowRight', 'Enter']) {
  test(`mantener ${key} apretada decide una sola tarjeta`, async ({ page }) => {
    await page.goto('/demo/explorar')
    await expectTopCard(page, TITLES[0]!)
    if (key === 'Enter') {
      await button(page, 'Me interesa').focus()
    } else {
      await topCard(page).focus()
    }

    // Playwright marks every down after the first one as an auto-repeat, like a held key.
    for (let i = 0; i < 20; i++) {
      await page.keyboard.down(key)
      await page.waitForTimeout(50)
    }
    await page.keyboard.up(key)

    await expectTopCard(page, TITLES[1]!)
    await expect(likedCounter(page)).toHaveText('Te interesan: 1')
  })
}

test('la tarjeta que sale no agrega desplazamiento horizontal y la siguiente aparece de a poco', async ({
  page,
}) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)

  // Sampled in the page, frame by frame: the exit lasts 280 ms and a round trip could miss it.
  const { overflow, cardRight, nextOpacity } = await page.evaluate(async () => {
    const root = document.documentElement
    const card = document.querySelector('[data-swipe-card]')
    document.querySelector<HTMLElement>('[data-decision="accept"]')?.click()
    let overflow = 0
    let cardRight = 0
    while (card?.isConnected) {
      overflow = Math.max(overflow, root.scrollWidth - root.clientWidth)
      cardRight = Math.max(cardRight, card.getBoundingClientRect().right - root.clientWidth)
      await new Promise(requestAnimationFrame)
    }
    const next = document.querySelector('[data-swipe-card]')!
    return { overflow, cardRight, nextOpacity: Number(getComputedStyle(next).opacity) }
  })

  expect(cardRight).toBeGreaterThan(0)
  expect(overflow).toBe(0)
  expect(nextOpacity).toBeLessThan(1)
})

test('las flechas siguen decidiendo con el foco en un botón', async ({ page }) => {
  await page.goto('/demo/explorar')
  await expectTopCard(page, TITLES[0]!)
  await button(page, 'Descartar').focus()

  await page.keyboard.press('ArrowRight')
  await expectTopCard(page, TITLES[1]!)
  await page.keyboard.press('ArrowRight')
  await expectTopCard(page, TITLES[2]!)

  await expect(likedCounter(page)).toHaveText('Te interesan: 2')
})
