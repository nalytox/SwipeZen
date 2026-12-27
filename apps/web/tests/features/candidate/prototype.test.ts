import { JobOfferPublicSchema, MatchDetailSchema } from '@swipzen/shared/common'
import { describe, expect, it } from 'vitest'
import { RouterView } from 'vue-router'
import { SAMPLE_MATCHES } from '../../../src/features/candidate/sample'
import { mountView } from '../auth/mountView'
import { SAMPLE_OFFERS } from './sampleOffers'

const open = (path: string) => mountView(RouterView, path)

type Wrapper = Awaited<ReturnType<typeof open>>['wrapper']

function article(wrapper: Wrapper, text: string) {
  const found = wrapper.findAll('article').find((item) => item.text().includes(text))
  if (!found) throw new Error(`No hay una tarjeta con "${text}"`)
  return found
}

describe('datos de ejemplo', () => {
  it.each([
    ['ofertas', JobOfferPublicSchema, SAMPLE_OFFERS],
    ['Matches', MatchDetailSchema, SAMPLE_MATCHES],
  ])('las %s cumplen su esquema', (_name, schema, items) => {
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) expect(schema.safeParse(item).error).toBeUndefined()
  })
})

describe('pantallas del candidato', () => {
  it('Matches muestra su título y el aviso de datos de ejemplo', async () => {
    const { wrapper, router } = await open('/candidato/matches')

    expect(router.currentRoute.value.name).toBe('candidate.matches')
    expect(wrapper.findAll('h1').map((h1) => h1.text())).toEqual(['Matches'])
    expect(wrapper.get('[role="note"]').text()).toContain('Datos de ejemplo')
  })

  it('el menú lleva a las cinco pantallas principales, en orden', async () => {
    const { wrapper } = await open('/candidato/matches')

    expect(
      wrapper
        .get('nav')
        .findAll('a')
        .map((link) => link.text()),
    ).toEqual(['Explorar', 'Por completar', 'Postulaciones', 'Matches', 'Perfil'])
  })
})

describe('matches', () => {
  const card = async (match: (typeof SAMPLE_MATCHES)[number]) =>
    article((await open('/candidato/matches')).wrapper, match.counterpart.name)

  const links = (wrapper: Awaited<ReturnType<typeof card>>) =>
    wrapper.findAll('a').map((link) => link.attributes('href'))

  it('con email y teléfono muestra ambos', async () => {
    const match = SAMPLE_MATCHES.find(({ counterpartContact: c }) => c.email && c.phone)!

    expect(links(await card(match))).toEqual([
      `mailto:${match.counterpartContact.email}`,
      `tel:${match.counterpartContact.phone!.replaceAll(' ', '')}`,
    ])
  })

  it('sin email muestra solo el teléfono', async () => {
    const match = SAMPLE_MATCHES.find(({ counterpartContact: c }) => !c.email && c.phone)!
    const wrapper = await card(match)

    expect(links(wrapper)).toEqual([`tel:${match.counterpartContact.phone!.replaceAll(' ', '')}`])
    expect(wrapper.text()).not.toMatch(/email|correo/i)
  })

  it('sin ningún contacto lo dice', async () => {
    const match = SAMPLE_MATCHES.find(({ counterpartContact: c }) => !c.email && !c.phone)!
    const wrapper = await card(match)

    expect(links(wrapper)).toEqual([])
    expect(wrapper.text()).toContain('no ha publicado datos de contacto')
  })
})
