import { expect } from '@playwright/test'
import { OWN_FILTERS, test } from '../../pages/candidate/offers'
import { setTextSize } from '../../support/textSize'

for (const [width, height] of [
  [375, 812],
  [320, 568],
] as const) {
  test(`a ${width} px con la letra al 200 %, «Te van a preguntar» no parte sus palabras`, async ({
    page,
    own,
    isMobile,
  }) => {
    test.skip(!isMobile, 'es de teléfono')
    const [offer] = await own.createOffers([
      { title: 'Tapicera', questions: ['¿Tienes experiencia con madera nativa?'] },
    ])
    await own.signUp()
    await page.setViewportSize({ width, height })
    await setTextSize(page, 200)
    await page.goto(`/candidato/ofertas/${offer!.id}?${OWN_FILTERS}`)

    const heading = page.getByRole('heading', { name: 'Te van a preguntar' })
    await expect(heading).toBeVisible()
    const lines = await heading.evaluate((element) => {
      const text = element.firstChild!
      const range = document.createRange()
      range.setStart(text, text.textContent!.indexOf('preguntar'))
      range.setEnd(text, text.textContent!.length)
      return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size
    })
    expect(lines).toBe(1)
  })
}
