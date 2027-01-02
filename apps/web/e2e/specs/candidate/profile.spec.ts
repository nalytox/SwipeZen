import { expect, test, type Locator } from '@playwright/test'
import { expectNoHorizontalOverflow, menu, register } from '../../support/auth'

test('una cuenta nueva completa su perfil y su experiencia, y todo sigue ahí al recargar', async ({
  page,
}) => {
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()

  await expect(page.getByLabel('Nombre *')).toHaveValue('')
  await expectNoHorizontalOverflow(page)
  await page.getByLabel('Nombre *').fill('Rocío')
  await page.getByLabel('Apellido *').fill('Paredes')
  await page.getByLabel('Ciudad').fill('San Fernando')
  await page.getByLabel('Profesión').fill('Técnica en refrigeración')
  await page.getByLabel('Área de interés').selectOption('Operaciones y producción')
  await page.getByLabel('Habilidades').fill('Soldadura, Lectura de planos')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()

  await expect(page.getByText('Guardamos tu perfil.')).toBeVisible()
  await expect(page.getByText('te falta completar: Teléfono y País.')).toBeVisible()
  const edit = page.getByRole('button', { name: 'Editar perfil' })
  await expect(edit).toBeFocused()

  await edit.click()
  await page.getByLabel('Teléfono').fill('+56 9 0000 0000')
  await page.getByLabel('País').fill('Chile')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(
    page.getByText('Para postular solo te falta subir tu CV.', { exact: true }),
  ).toBeVisible()

  const dialog = page.getByRole('dialog')
  const add = page.getByRole('button', { name: 'Agregar experiencia' })
  for (const [position, start] of [
    ['Jefa de mantención', '2023-01-01'],
    ['Ayudante técnica', '2019-03-01'],
  ] as const) {
    await add.click()
    await dialog.getByLabel('Cargo').fill(position)
    await dialog.getByLabel('Empresa').fill('Frigorífico Sur')
    await dialog.getByLabel('Inicio').fill(start)
    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(add).toBeFocused()
  }

  await page.getByRole('button', { name: 'Editar Jefa de mantención' }).click()
  await dialog.getByLabel('Cargo').fill('Jefa de turno')
  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('heading', { name: 'Jefa de turno' })).toBeVisible()

  await page.getByRole('button', { name: 'Borrar Ayudante técnica' }).click()
  await dialog.getByRole('button', { name: 'Borrar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Ayudante técnica' })).toHaveCount(0)
  await expect(add).toBeFocused()

  await page.reload()

  await expect(page.getByRole('heading', { name: 'Rocío Paredes' })).toBeVisible()
  await expect(page.getByText('San Fernando, Chile')).toBeVisible()
  await expect(page.getByText('+56 9 0000 0000')).toBeVisible()
  await expect(page.getByText('Lectura de planos')).toBeVisible()
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Jefa de turno'])
  await expect(page.getByText(/2023 – actualidad/)).toBeVisible()
  await expect(page.getByText('Aún no agregas formación.')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('con el perfil a medio escribir, pregunta antes de salir y antes de recargar', async ({
  page,
}) => {
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  const link = (name: string) => menu(page, 'Candidato').getByRole('link', { name })
  await link('Perfil').click()
  await page.getByLabel('Nombre *').fill('Rocío')

  const questions: string[] = []
  page.on('dialog', async (dialog) => {
    questions.push(dialog.type())
    await (questions.length === 1 ? dialog.dismiss() : dialog.accept())
  })

  await link('Postulaciones').click()
  await expect.poll(() => questions).toEqual(['confirm'])
  await expect(page).toHaveURL('/candidato/perfil')
  await expect(page.getByLabel('Nombre *')).toHaveValue('Rocío')

  await page.reload()
  expect(questions).toEqual(['confirm', 'beforeunload'])
  await expect(page.getByLabel('Nombre *')).toHaveValue('')

  await link('Postulaciones').click()
  await expect(page).toHaveURL('/candidato/postulaciones')
  expect(questions).toHaveLength(2)
})

// `toBeInViewport` does not tell if the menu covers it.
function expectUncovered(alert: Locator) {
  const corners = () =>
    alert.evaluate((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      const seen = (x: number, y: number) => element.contains(document.elementFromPoint(x, y))
      return [seen(left + 1, top + 1), seen(right - 1, bottom - 1)]
    })
  return expect.poll(corners).toEqual([true, true])
}

test('si falla guardar con Enter desde un campo de arriba, el error queda a la vista', async ({
  page,
}) => {
  // From the start: a request sent right after adding the route can escape it.
  let isCut = false
  await page.route('**/candidates/me**', (route) =>
    isCut && route.request().method() !== 'GET' ? route.abort() : route.fallback(),
  )
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()
  await page.getByLabel('Nombre *').fill('Rocío')
  await page.getByLabel('Apellido *').fill('Paredes')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await page.getByRole('button', { name: 'Editar perfil' }).click()
  await expect(page.getByLabel('Nombre *')).toBeFocused()

  isCut = true
  await page.keyboard.press('Enter')
  await expectUncovered(page.getByRole('main').getByRole('alert'))
  await expect(page.getByLabel('Nombre *')).toBeFocused()
  await page.getByRole('button', { name: 'Cancelar' }).click()

  const dialog = page.getByRole('dialog')
  for (const [add, fields] of [
    ['Agregar experiencia', ['Empresa', 'Cargo']],
    ['Agregar formación', ['Institución', 'Título o curso']],
  ] as const) {
    await page.getByRole('button', { name: add }).click()
    await dialog.getByLabel('Inicio').fill('2023-01-01')
    for (const label of fields) await dialog.getByLabel(label).fill('Frigorífico Sur')
    const first = dialog.getByLabel(fields[1])
    await first.press('Enter')
    await expectUncovered(dialog.getByRole('alert'))
    await expect(first).toBeFocused()
    await dialog.getByRole('button', { name: 'Cancelar' }).click()
  }
})

test('al volver a Perfil antes de que termine el primer guardado, espera y muestra lo guardado', async ({
  page,
}) => {
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  const link = (name: string) => menu(page, 'Candidato').getByRole('link', { name })
  await link('Perfil').click()
  await page.getByLabel('Nombre *').fill('Rocío')
  await page.getByLabel('Apellido *').fill('Paredes')

  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/candidates/me', async (route) => {
    if (route.request().method() === 'PUT') await held
    await route.fallback()
  })
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await link('Postulaciones').click()
  await expect(page).toHaveURL('/candidato/postulaciones')
  await link('Perfil').click()
  await expect(page.getByText('Cargando tu perfil')).toBeVisible()
  await expect(page.getByLabel('Nombre *')).toHaveCount(0)

  release()
  await expect(page.getByRole('heading', { name: 'Rocío Paredes' })).toBeVisible()
})

test('si se pierde la respuesta de lo que se guardó o se borró, al cancelar se ve lo último', async ({
  page,
}) => {
  await register(page, /busco empleo/i)
  await expect(page).toHaveURL('/candidato')
  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()
  await page.getByLabel('Nombre *').fill('Rocío')
  await page.getByLabel('Apellido *').fill('Paredes')
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await page.getByRole('button', { name: 'Editar perfil' }).click()
  await page.getByLabel('Profesión').fill('Barnizadora')

  // The API gets it, and the browser does not get the answer.
  await page.route('**/candidates/me**', async (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    await route.fetch()
    await route.abort('connectionreset')
  })
  await page.route('**/candidates/me/experiences**', async (route) => {
    await route.fetch()
    await route.abort('connectionreset')
  })
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  await expect(page.getByText('No sabemos si se guardó tu perfil.')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByText('Barnizadora')).toBeVisible()

  const dialog = page.getByRole('dialog')
  const item = page.getByRole('heading', { level: 3, name: 'Tapicera' })
  await page.getByRole('button', { name: 'Agregar experiencia' }).click()
  await dialog.getByLabel('Cargo').fill('Tapicera')
  await dialog.getByLabel('Empresa').fill('Sur')
  await dialog.getByLabel('Inicio').fill('2023-01-01')
  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(dialog.getByText('No sabemos si se guardó tu experiencia.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(item).toBeVisible()

  await page.getByRole('button', { name: 'Borrar Tapicera' }).click()
  await dialog.getByRole('button', { name: 'Borrar' }).click()
  await expect(dialog.getByText('No sabemos si se borró.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByText('Aún no agregas experiencia.')).toBeVisible()
  await expect(item).toHaveCount(0)
})
