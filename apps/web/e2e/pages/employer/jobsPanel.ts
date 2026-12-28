import type { Page } from '@playwright/test'

export const PANEL = '/empresa'
export const JOBS_REQUEST = '**/api/v1/employer/jobs'

// The block of one offer, found by its title.
export function offerCard(page: Page, title: string) {
  return page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}
