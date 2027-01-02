import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoHorizontalOverflow, menu, register } from '../../support/auth'
import { centerOf } from '../../support/drag'

const COMPANY = 'Panadería Tres Hornos'
const UPLOAD = '**/api/v1/employers/me/image?*'
const NO_CONTACT = 'Deja un correo o un teléfono, para que puedan contactarte.'

// From one to the next only one channel changes, and it goes all the way, so neither the JPG nor the
// blur between two of them looks like a third one.
const STRIPES = ['#f00', '#ff0', '#0f0', '#0ff', '#00f', '#f0f']

type Axis = 'x' | 'y'

async function openEmptyProfile(page: Page) {
  await register(page, /busco talento/i)
  await expect(page).toHaveURL('/empresa')
  await menu(page, 'Empresa').getByRole('link', { name: 'Perfil' }).click()
}

async function createProfile(page: Page, companyName = COMPANY) {
  await openEmptyProfile(page)
  for (const [label, value] of [
    ['Nombre de la empresa', companyName],
    ['Descripción', 'Pan de masa madre para cafeterías y almacenes.'],
    ['Ciudad', 'San Fernando'],
    ['País', 'Chile'],
    ['Sitio web', 'https://treshornos.example'],
    ['Correo de contacto', 'personas@treshornos.example'],
    ['Teléfono', '+56 9 0000 0000'],
  ] as const) {
    await page.getByLabel(label).fill(value)
  }
  await page.getByRole('button', { name: 'Guardar perfil' }).click()
  // On a phone it covers the place where the photo will be.
  await page.getByRole('button', { name: 'Cerrar aviso' }).click()
}

// Twice as wide as tall: it comes in as horizontal, and both shapes leave something out.
async function stripedPhoto(page: Page, name: string, axis: Axis, mimeType = 'image/png') {
  const base64 = await page.evaluate(
    ({ stripes, axis, mimeType }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 600
      const context = canvas.getContext('2d')!
      stripes.forEach((color, index) => {
        context.fillStyle = color
        if (axis === 'x') context.fillRect(index * 200, 0, 200, 600)
        else context.fillRect(0, index * 100, 1200, 100)
      })
      return canvas.toDataURL(mimeType).split(',')[1]!
    },
    { stripes: STRIPES, axis, mimeType },
  )
  return { name, mimeType, buffer: Buffer.from(base64, 'base64') }
}

// As a phone held upright saves it: lying down, with the EXIF note that says how to turn it. Its
// left side is the top of the photo.
async function phonePhoto(page: Page, name: string) {
  const photo = await stripedPhoto(page, name, 'x', 'image/jpeg')
  const exif = Buffer.from(
    'ffe1002245786966000049492a00080000000100120103000100000006000000' + '00000000',
    'hex',
  )
  const [start, rest] = [photo.buffer.subarray(0, 2), photo.buffer.subarray(2)]
  return { ...photo, buffer: Buffer.concat([start, exif, rest]) }
}

// The ones that can be seen in a picture, from one side to the other.
function stripesIn(page: Page, picture: Buffer, axis: Axis) {
  return page.evaluate(
    async ({ base64, axis }) => {
      const file = new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))])
      // Ten pixels in a row are enough for stripes this wide.
      const [width, height] = axis === 'x' ? [10, 1] : [1, 10]
      const context = new OffscreenCanvas(width, height).getContext('2d')!
      context.drawImage(await createImageBitmap(file), 0, 0, width, height)
      const { data } = context.getImageData(0, 0, width, height)
      const colors = Array.from({ length: 10 }, (_, pixel) => {
        const channels = [...data.slice(pixel * 4, pixel * 4 + 3)]
        return `#${channels.map((channel) => (channel > 127 ? 'f' : '0')).join('')}`
      })
      return colors.filter((color, index) => color !== colors[index - 1])
    },
    { base64: picture.toString('base64'), axis },
  )
}

function framing(page: Page) {
  return page.getByRole('slider', { name: 'Encuadre' })
}

function save(page: Page) {
  return page.getByRole('button', { name: 'Guardar', exact: true })
}

async function expectFramed(page: Page, axis: Axis, stripes: string[]) {
  await expect
    .poll(async () => stripesIn(page, await framing(page).screenshot(), axis))
    .toEqual(stripes)
}

// The file that was saved, and not only how it looks: the profile would crop one of another shape.
async function expectSaved(page: Page, ratio: number, axis: Axis, stripes: string[]) {
  const image = page.getByRole('img', { name: `Imagen de ${COMPANY}` })
  await expect(image).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => ({
        file: element.naturalWidth / element.naturalHeight,
        screen: element.clientWidth / element.clientHeight,
      })),
    )
    .toEqual({ file: expect.closeTo(ratio, 1), screen: expect.closeTo(ratio, 1) })
  const file = await page.request.get((await image.getAttribute('src'))!)
  expect(await stripesIn(page, await file.body(), axis)).toEqual(stripes)
}

// With real touches on the phone, where dragging up is also how the page scrolls (see touchDrag).
async function dragUp(target: Locator, distance: number, isMobile: boolean) {
  const page = target.page()
  const { x, y } = await centerOf(target)
  if (!isMobile) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - distance, { steps: 10 })
    await page.mouse.up()
    return
  }
  const client = await page.context().newCDPSession(page)
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
  ) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', [{ x, y }])
  for (let step = 1; step <= 10; step++) {
    await touch('touchMove', [{ x, y: y - (distance * step) / 10 }])
  }
  await touch('touchEnd', [])
  await client.detach()
}

// Nothing sticks out of the screen, and no text or picture is over another.
async function expectTidy(page: Page) {
  await expectNoHorizontalOverflow(page)
  const overlapping = () =>
    page.getByRole('main').evaluate((main) => {
      const pieces = [...main.querySelectorAll('img')].map((image) => ({
        name: image.alt || 'la foto',
        boxes: [...image.getClientRects()],
      }))
      const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
      while (texts.nextNode()) {
        const text = texts.currentNode
        const name = text.textContent!.trim()
        if (!name || text.parentElement!.closest('.sr-only')) continue
        const range = document.createRange()
        range.selectNodeContents(text)
        pieces.push({ name, boxes: [...range.getClientRects()] })
      }
      // The box of a line is taller than its letters, so it can touch the next one.
      const overlap = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      return pieces.flatMap((one, index) =>
        pieces
          .slice(index + 1)
          .filter((other) => one.boxes.some((a) => other.boxes.some((b) => overlap(a, b))))
          .map((other) => `${one.name} | ${other.name}`),
      )
    })
  await expect.poll(overlapping).toEqual([])
}

test('una empresa nueva agrega su imagen, la encuadra, la cambia a la otra forma y la quita', async ({
  page,
  isMobile,
}) => {
  await createProfile(page)
  await expectTidy(page)

  await page.getByLabel('Agregar imagen').setInputFiles(await stripedPhoto(page, 'pan.png', 'y'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu imagen')
  await expect(page.getByRole('radio', { name: 'Horizontal' })).toBeChecked()
  await expectTidy(page)
  await dragUp(framing(page), 60, isMobile)
  await expectFramed(page, 'y', STRIPES.slice(2))
  await save(page).click()

  await expect(page.getByText('Guardamos tu imagen.')).toBeVisible()
  const change = page.getByRole('button', { name: 'Cambiar imagen' })
  await expect(change).toBeFocused()
  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expectSaved(page, 3, 'y', STRIPES.slice(2))
  }
  await expectTidy(page)

  await change.click()
  await expect(page.getByText('Tu imagen actual')).toBeVisible()
  await expectTidy(page)
  await page
    .getByLabel('Cambiar', { exact: true })
    .setInputFiles(await stripedPhoto(page, 'horno.png', 'x'))
  await page.getByRole('radio', { name: 'Horizontal' }).press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Cuadrada' })).toBeChecked()
  await page.keyboard.press('Shift+Tab')
  await expect(framing(page)).toBeFocused()
  for (let press = 0; press < 6; press++) await page.keyboard.press('ArrowLeft')
  await expect(framing(page)).toHaveAttribute('aria-valuenow', '20')
  await expectFramed(page, 'x', STRIPES.slice(0, 4))
  await expectTidy(page)
  await save(page).press('Enter')

  await expect(change).toBeFocused()
  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expectSaved(page, 1, 'x', STRIPES.slice(0, 4))
  }
  await expectTidy(page)

  await change.click()
  await page.getByRole('button', { name: 'Quitar' }).click()
  await expect(page.getByText('Quitaste la imagen.')).toBeVisible()
  await expect(page.getByLabel('Agregar imagen')).toBeFocused()
  await page.reload()
  await expect(page.getByLabel('Agregar imagen')).toBeAttached()
  await expect(page.getByRole('img', { name: `Imagen de ${COMPANY}` })).toHaveCount(0)
})

test('una foto que no se puede abrir avisa y deja elegir otra', async ({ page }) => {
  await createProfile(page)
  // It says that it is a photo, so only opening it can tell.
  const broken = { name: 'rota.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') }
  await page.getByLabel('Agregar imagen').setInputFiles(broken)

  const alert = page.getByRole('alert')
  await expect(alert).toHaveText('No pudimos abrir esa foto. Prueba con otra, en JPG, PNG o WebP.')
  await expect(page.getByText(broken.name)).toBeVisible()
  await expect(save(page)).toHaveCount(0)
  await expectTidy(page)

  await page
    .getByLabel('Cambiar', { exact: true })
    .setInputFiles(await stripedPhoto(page, 'horno.png', 'y'))
  await expect(alert).toHaveCount(0)
  await expect(page.getByText('horno.png')).toBeVisible()
  await expectFramed(page, 'y', STRIPES.slice(1, 5))
  await expect(save(page)).toBeEnabled()
})

test('una foto tomada con el teléfono de pie se encuadra y se guarda derecha', async ({ page }) => {
  await createProfile(page)
  await page.getByLabel('Agregar imagen').setInputFiles(await phonePhoto(page, 'local.jpg'))

  await expect(page.getByRole('radio', { name: 'Cuadrada' })).toBeChecked()
  await expectFramed(page, 'y', STRIPES.slice(1, 5))
  await save(page).click()
  await expectSaved(page, 1, 'y', STRIPES.slice(1, 5))
})

test('a 320 px el nombre no se parte a media palabra y la imagen cuadrada llena su lugar', async ({
  page,
}) => {
  const name = 'Agroindustrial Los Aromos'
  await page.setViewportSize({ width: 320, height: 568 })
  await createProfile(page, name)
  await page.getByLabel('Agregar imagen').setInputFiles(await phonePhoto(page, 'local.jpg'))
  await save(page).click()
  const image = page.getByRole('img', { name: `Imagen de ${name}` })
  await expect(image).toBeVisible()

  const broken = page.getByRole('heading', { level: 2, name }).evaluate((heading) => {
    const text = heading.firstChild!
    return [...text.textContent!.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
      const range = document.createRange()
      range.setStart(text, index)
      range.setEnd(text, index + word.length)
      return range.getClientRects().length > 1 ? [word] : []
    })
  })
  expect(await broken).toEqual([])
  const below = await image.evaluate(
    (element) =>
      element.parentElement!.getBoundingClientRect().bottom -
      element.getBoundingClientRect().bottom,
  )
  expect(below).toBeLessThan(1)
  await expectTidy(page)
})

test('si la subida falla dice por qué, y al reintentar sube la misma foto con su encuadre', async ({
  page,
  isMobile,
}) => {
  await createProfile(page)
  await page.getByLabel('Agregar imagen').setInputFiles(await stripedPhoto(page, 'horno.png', 'y'))
  await expectFramed(page, 'y', STRIPES.slice(1, 5))
  const { width, height } = (await framing(page).boundingBox())!
  // On the fourth stripe, which starts right in the middle, to bring it to the center.
  const point = { position: { x: width / 2, y: height * 0.625 } }
  await (isMobile ? framing(page).tap(point) : framing(page).click(point))
  await expectFramed(page, 'y', STRIPES.slice(1))

  await page.route(UPLOAD, async (route) => {
    await expect(page.getByRole('button', { name: /^Subiendo/ })).toBeDisabled()
    await route.abort()
  })
  await save(page).click()
  await expect(page.getByRole('alert')).toHaveText('No pudimos conectar con el servidor.')
  await expect(page.getByText('horno.png')).toBeVisible()
  await expectFramed(page, 'y', STRIPES.slice(1))
  await expectTidy(page)

  await page.unroute(UPLOAD)
  await save(page).click()
  await expectSaved(page, 3, 'y', STRIPES.slice(1))
})

test('sin correo ni teléfono el perfil no se guarda, y con uno de los dos sí', async ({ page }) => {
  const name = page.getByLabel('Nombre de la empresa')
  const email = page.getByLabel('Correo de contacto')
  const phone = page.getByLabel('Teléfono')
  const submit = page.getByRole('button', { name: 'Guardar perfil' })
  const edit = page.getByRole('button', { name: 'Editar perfil' })
  const expectMissing = async () => {
    await expect(email).toBeFocused()
    await expect(email).toHaveAccessibleDescription(NO_CONTACT)
    await expect(page.getByText(NO_CONTACT)).toBeInViewport({ ratio: 1 })
    await expectTidy(page)
  }

  await openEmptyProfile(page)
  await name.fill(COMPANY)
  await submit.click()
  await expectMissing()
  await page.reload()
  await expect(name).toHaveValue('')

  await name.fill(COMPANY)
  await phone.fill('+56 9 0000 0000')
  await submit.click()
  await expect(edit).toBeFocused()

  await edit.click()
  await phone.clear()
  await submit.click()
  await expectMissing()
  await email.fill('personas@treshornos.example')
  await submit.click()
  await expect(edit).toBeFocused()

  await page.reload()
  await expect(page.getByText('personas@treshornos.example')).toBeVisible()
  await expect(page.getByText('+56 9 0000 0000')).toHaveCount(0)
})
