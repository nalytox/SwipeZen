import type { Page } from '@playwright/test'

// Longer than what a deck ignores clicks for after a decision. A person takes more than that to look
// at the next card, but a test does not.
export async function letCardSettle(page: Page) {
  await page.waitForTimeout(600)
}

export async function decide(page: Page, name: string) {
  await letCardSettle(page)
  await page.getByRole('button', { name, exact: true }).click()
}
