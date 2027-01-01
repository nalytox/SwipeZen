import { JobOfferPublicSchema, type JobOfferCard } from '@swipzen/shared/common'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileUrl } from '../../../src/api/client'
import OfferCard from '../../../src/features/candidate/deck/OfferCard.vue'
import { offerCard, stubScreen } from './mountExplore'
import { SAMPLE_OFFERS } from './sampleOffers'

beforeEach(() => stubScreen())
afterEach(() => vi.unstubAllGlobals())

function linesOf(changes: Partial<JobOfferCard>) {
  const wrapper = mount(OfferCard, { props: { offer: { ...SAMPLE_OFFERS[0]!, ...changes } } })
  return wrapper.findAll('p').map((line) => line.text())
}

it('las ofertas de los tests cumplen su esquema', () => {
  for (const offer of SAMPLE_OFFERS) {
    expect(JobOfferPublicSchema.safeParse(offer).error).toBeUndefined()
  }
})

describe('OfferCard', () => {
  it('muestra empresa, sueldo, lugar, contrato y resumen, en ese orden', () => {
    const offer: Partial<JobOfferCard> = {
      companyName: 'Vivero Los Coihues',
      salaryMin: 700_000,
      salaryMax: null,
      salaryCurrency: 'CLP',
      modality: 'HYBRID',
      location: 'Machalí',
      contractType: 'Honorarios',
      summary: 'Cuidarás las plantas del invernadero.',
    }
    expect(linesOf(offer)).toEqual([
      'Vivero Los Coihues',
      'Desde $700.000',
      'Híbrido en Machalí',
      'Honorarios',
      'Cuidarás las plantas del invernadero.',
    ])
  })

  it.each([
    ['Indefinido', 'Contrato indefinido'],
    ['Plazo fijo', 'Plazo fijo'],
    ['Por obra o faena', 'Por obra o faena'],
  ])('un contrato «%s» se lee «%s»', (contractType, expected) => {
    expect(linesOf({ contractType })).toContain(expected)
  })
})

describe('OfferCard con imagen de la empresa', () => {
  const IMAGE_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
  const mountCard = (shape: JobOfferCard['companyImageShape'], id: string | null = IMAGE_ID) =>
    mount(OfferCard, {
      props: { offer: offerCard(1, { companyImageFileId: id, companyImageShape: shape }) },
    })
  const lines = (wrapper: ReturnType<typeof mountCard>) =>
    wrapper.findAll('p').map((line) => line.text())
  const PLAIN = [
    'Nube Canela Software',
    'Desde $1.200.000',
    'Híbrido en Rancagua',
    'Contrato indefinido',
    'Resumen 1',
  ]

  it('horizontal: la imagen va antes que lo de siempre', () => {
    const wrapper = mountCard('WIDE')
    const image = wrapper.get('img')
    expect(image.attributes()).toMatchObject({
      src: fileUrl(IMAGE_ID),
      alt: '',
      draggable: 'false',
    })
    expect(lines(wrapper)).toEqual(PLAIN)
  })

  it('cuadrada: empresa y lugar van a su lado, y no se repiten abajo', () => {
    const wrapper = mountCard('SQUARE')
    expect(wrapper.find('img').exists()).toBe(true)
    expect(lines(wrapper)).toEqual([
      'Nube Canela Software',
      'Híbrido en Rancagua',
      'Desde $1.200.000',
      'Contrato indefinido',
      'Resumen 1',
    ])
    expect(wrapper.get('article').text()).not.toContain('Nube Canela Software')
  })

  it.each(['WIDE', 'SQUARE'] as const)('si no carga (%s), la tarjeta de siempre', async (shape) => {
    const wrapper = mountCard(shape)
    await wrapper.get('img').trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(lines(wrapper)).toEqual(PLAIN)
  })

  it('si una no carga, la siguiente igual se intenta', async () => {
    const wrapper = mountCard('WIDE')
    await wrapper.get('img').trigger('error')
    const { offer } = wrapper.props()
    const companyImageFileId = '00000000-0000-4000-9000-000000000099'
    await wrapper.setProps({ offer: { ...offer, companyImageFileId } })
    expect(wrapper.get('img').attributes('src')).toContain(companyImageFileId)
  })

  it('sin imagen, o en una pantalla muy baja, la tarjeta de siempre', () => {
    expect(mountCard(null, null).find('img').exists()).toBe(false)
    stubScreen({ short: true })
    const wrapper = mountCard('SQUARE')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(lines(wrapper)).toEqual(PLAIN)
  })
})
