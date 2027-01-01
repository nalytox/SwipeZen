import { expect, type Page } from '@playwright/test'

// Every line of text, inside the screen and inside whatever clips it.
export async function expectNothingCut(page: Page) {
  const cut = await page.evaluate(async () => {
    await document.fonts.ready
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement!
      if (!node.textContent!.trim() || parent.closest('.sr-only, option')) continue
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
