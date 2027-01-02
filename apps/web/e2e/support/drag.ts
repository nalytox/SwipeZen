import type { Locator, Page } from '@playwright/test'

export async function centerOf(target: Locator) {
  const box = await target.boundingBox()
  if (!box) throw new Error('The element is not visible, so it has no center')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

export async function mouseDrag(page: Page, card: Locator, deltaX: number) {
  const { x, y } = await centerOf(card)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + deltaX, y, { steps: 10 })
  await page.mouse.up()
}

// Real touches through CDP, because Playwright has no API for a touch drag. Synthetic pointer events
// would pass even without touch-action, when on a phone the browser takes the gesture as a scroll.
export async function touchDrag(card: Locator, deltaX: number) {
  const { x, y } = await centerOf(card)
  const page = card.page()
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchX?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: touchX === undefined ? [] : [{ x: touchX, y }],
    })

  await touch('touchStart', x)
  for (let step = 1; step <= 10; step++) await touch('touchMove', x + (deltaX * step) / 10)
  await touch('touchEnd')
  await client.detach()
}

// Two fingers that start together and move apart, as to zoom in.
export async function pinchOpen(card: Locator, distance: number) {
  const { x, y } = await centerOf(card)
  const page = card.page()
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', apart?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        apart === undefined
          ? []
          : [
              { x: x - 20 - apart, y, id: 1 },
              { x: x + 20 + apart, y, id: 2 },
            ],
    })

  await touch('touchStart', 0)
  for (let step = 1; step <= 10; step++) await touch('touchMove', (distance * step) / 10)
  await touch('touchEnd')
  await client.detach()
}
