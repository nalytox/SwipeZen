import { expect, test } from '@playwright/test'
import {
  expectNoHorizontalOverflow,
  loginAs,
  logout,
  menu,
  register,
  SEED_CANDIDATE,
  submitLogin,
} from '../../support/auth'

test('un candidato del seed ingresa, llega a su layout y conserva la sesión al recargar', async ({
  page,
}) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(page).toHaveURL('/candidato')
  await expect(menu(page, 'Candidato')).toBeVisible()

  await page.reload()

  await expect(menu(page, 'Candidato')).toBeVisible()
  await expect(page).toHaveURL('/candidato')
})

test('una contraseña incorrecta muestra el error y no deja entrar', async ({ page }) => {
  await page.goto('/ingresar')
  await submitLogin(page, SEED_CANDIDATE, 'Incorrecta123')

  await expect(page.getByRole('alert')).toContainText('incorrectos')
  await expect(page).toHaveURL('/ingresar')
})

test('cerrar sesión se mantiene después de recargar', async ({ page }) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()

  await logout(page, 'Candidato')
  await expect(page).toHaveURL('/ingresar')

  await page.goto('/candidato')
  await expect(page).toHaveURL('/ingresar?redirect=/candidato')
})

test('si la API no confirma el cierre, avisa y la sesión sigue a la vista', async ({ page }) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()
  await page.route('**/api/v1/auth/logout', (route) => route.abort())

  await logout(page, 'Candidato')
  await expect(page.getByText(/no pudimos cerrar/i)).toBeVisible()
  await expect(page).toHaveURL(/\/candidato(\/perfil)?$/)
  await expect(menu(page, 'Candidato')).toBeVisible()

  await page.unroute('**/api/v1/auth/logout')
  await logout(page, 'Candidato')
  await expect(page).toHaveURL('/ingresar')
})

test('"Cerrar sesión" va en Perfil en el teléfono y en la barra en escritorio, nunca dos veces', async ({
  page,
  isMobile,
}) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()
  const button = page.getByRole('button', { name: 'Cerrar sesión' })
  await expect(button).toHaveCount(isMobile ? 0 : 1)

  await menu(page, 'Candidato').getByRole('link', { name: 'Perfil' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(button).toHaveCount(1)
  await expect(button).toBeInViewport({ ratio: 1 })
})

test('una cuenta nueva de candidato llega a su inicio', async ({ page }) => {
  await register(page, /busco empleo/i)

  await expect(page).toHaveURL('/candidato')
  await expect(menu(page, 'Candidato')).toBeVisible()
})

test('un candidato que abre una ruta de empresa vuelve a su inicio', async ({ page }) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()

  await page.goto('/empresa')

  await expect(page).toHaveURL('/candidato')
})

test('dos pestañas que cargan a la vez conservan la sesión', async ({ page, context }) => {
  await loginAs(page, SEED_CANDIDATE)
  await expect(menu(page, 'Candidato')).toBeVisible()
  const other = await context.newPage()

  await Promise.all([page.reload(), other.goto('/candidato')])

  await expect(menu(page, 'Candidato')).toBeVisible()
  await expect(menu(other, 'Candidato')).toBeVisible()
})

test('recorre todas las pantallas del menú sin desborde horizontal', async ({ page }) => {
  await loginAs(page, SEED_CANDIDATE)

  for (const [link, path] of [
    ['Por completar', '/candidato/por-completar'],
    ['Postulaciones', '/candidato/postulaciones'],
    ['Matches', '/candidato/matches'],
    ['Perfil', '/candidato/perfil'],
    ['Explorar', '/candidato'],
  ] as const) {
    await menu(page, 'Candidato').getByRole('link', { name: link }).click()
    await expect(page).toHaveURL(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // These already come from the API; the others wait for their endpoint.
    if (link === 'Perfil') {
      await expect(page.getByRole('button', { name: /^(Editar|Guardar) perfil$/ })).toBeVisible()
    } else if (link === 'Explorar') {
      await expect(page.getByRole('region', { name: 'Ofertas', exact: true })).toBeVisible()
      await expect(page.getByRole('note')).toHaveCount(0)
    } else if (link === 'Por completar' || link === 'Postulaciones') {
      await expect(page.getByRole('note')).toHaveCount(0)
    } else {
      await expect(page.getByRole('note')).toContainText('Datos de ejemplo')
    }
    await expectNoHorizontalOverflow(page)
  }
})
