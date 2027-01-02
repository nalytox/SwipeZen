import { expect, type Page } from '@playwright/test'
import {
  heading,
  mockApplication,
  offerWithApplicants,
  onCard,
  openDeck,
  pauseBetweenClicks,
} from '../../pages/employer/applications'
import { button, expectCleanLayout, test } from '../../pages/employer/jobForm'
import { PANEL } from '../../pages/employer/jobsPanel'
import { expectNothingCut } from '../../pages/employer/layout'
import { menu } from '../../support/auth'
import { setTextSize } from '../../support/textSize'

const API_URL = 'http://localhost:3000/api/v1'
const PATH = '/empresa/matches/por-confirmar'

const people = (page: Page) => page.getByRole('main').getByRole('listitem')
const names = (page: Page) => people(page).getByRole('heading')
const more = (page: Page) => button(page, 'Ver más')

test('a quien se aceptó se le ve ahí hasta que confirma, aunque se elimine la oferta', async ({
  page,
  company,
  own,
}) => {
  const { jobId, title, applicants } = await offerWithApplicants(page, company, own, [
    { firstName: 'Elena', lastName: 'Rojas' },
    { firstName: 'Tomás', lastName: 'Vidal' },
  ])
  const [elena, tomas] = applicants

  await menu(page, 'Empresa').getByRole('link', { name: 'Matches' }).click()
  await page.getByRole('link', { name: 'Por confirmar' }).click()
  await expect(page).toHaveURL(PATH)
  await expect(page.getByRole('heading', { name: 'Nadie por confirmar' })).toBeVisible()
  await expectCleanLayout(page)
  await page.getByRole('link', { name: 'Ir a Ofertas' }).click()

  await openDeck(page, title)
  for (const { name } of applicants) {
    await expect(onCard(page)).toHaveText(name)
    const reviewed = page.waitForResponse((response) => response.url().endsWith('/review'))
    await button(page, 'Aceptar').click()
    expect((await reviewed).status()).toBe(200)
    await pauseBetweenClicks(page)
  }

  await page.goto(`/empresa/ofertas/${jobId}/editar`)
  await button(page, 'Eliminar oferta').click()
  await button(page.getByRole('dialog'), 'Eliminar oferta').click()
  await expect(page).toHaveURL(PANEL)

  await page.goto(PATH)
  await expect(names(page)).toHaveText([tomas!.name, elena!.name])
  await expect(people(page).first()).toContainText(title)
  await expectCleanLayout(page)

  await page.getByRole('link', { name: elena!.name }).click()
  await expect(heading(page)).toHaveText(elena!.name)
  await expect(page.getByText(`Falta que ${elena!.name} confirme`)).toBeVisible()
  await expect(button(page, 'Ver su CV')).toBeEnabled()
  await page.getByRole('link', { name: 'Volver a la lista' }).click()
  await expect(names(page)).toHaveCount(2)

  const confirmed = await page.request.post(`${API_URL}/matches`, {
    headers: elena!.headers,
    data: { applicationId: elena!.applicationId },
  })
  expect(confirmed.status()).toBe(201)
  await page.reload()
  await expect(names(page)).toHaveText([tomas!.name])

  await page.getByRole('link', { name: 'Volver a Matches' }).click()
  await expect(page.getByRole('article').getByRole('heading')).toHaveText([elena!.name])
})

test('"Ver más" trae al resto, y los textos muy largos no se cortan en 320 px ni con letra grande', async ({
  page,
  company,
}) => {
  const accepted = (firstName: string, lastName: string, title: string) =>
    mockApplication(
      firstName,
      { status: 'ACCEPTED', jobOffer: { id: '00000000-0000-4000-8000-000000000101', title } },
      lastName,
    )
  const first = [
    accepted(
      'María de los Ángeles',
      'Fernández-Villavicencio Etcheverry',
      'Especialista en transformación digital e interoperabilidad de sistemas agroindustriales',
    ),
    accepted(
      'Maximilianoooooooooooooooooooooooo',
      'Wolfeschlegelsteinhausenbergerdorff',
      'Otorrinolaringologíaadministrativacomputacionalizada',
    ),
  ]
  const last = accepted('Camila', 'Soto', 'Soporte a clientes')
  await page.route(
    (url) => url.pathname.endsWith('/api/v1/employer/applications'),
    (route) => {
      const isSecond = new URL(route.request().url()).searchParams.has('cursor')
      // With one that was already shown, which must not show twice.
      const answer = isSecond
        ? { items: [first[1], last], nextCursor: null }
        : { items: first, nextCursor: 'siguiente' }
      return route.fulfill({ json: answer })
    },
  )
  await company.signUp()
  await page.setViewportSize({ width: 320, height: 568 })

  for (const textSize of [100, 200]) {
    await setTextSize(page, textSize)
    await page.goto(PATH)
    await expect(names(page)).toHaveCount(2)
    await expectCleanLayout(page)
    await expectNothingCut(page)

    // With the keyboard, so that the focus shows.
    await more(page).press('Enter')
    await expect(names(page)).toHaveCount(3)
    await expect(more(page)).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Camila Soto' })).toBeFocused()
    await expect(names(page).last()).toHaveCSS('outline-style', 'solid')
    await expectNothingCut(page)
    // Nothing fixed, like the menu, stays over the end of the list.
    await page.getByRole('link', { name: 'Camila Soto' }).click({ trial: true })
  }
})
