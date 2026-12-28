import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import JobToReview from '../../../src/features/employer/jobs/JobToReview.vue'

function mountJob(pending: number) {
  return mount(JobToReview, {
    props: {
      job: {
        id: '855517d1-28ab-4a1a-a3c4-48aae4044226',
        title: 'Bodeguera o bodeguero',
        status: 'ACTIVE',
        counts: { PENDING: pending, ACCEPTED: 1, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 },
      },
    },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('oferta con postulantes por revisar', () => {
  it('dice cuántos son, resume lo demás y lleva a revisarlos', () => {
    const wrapper = mountJob(12)

    expect(wrapper.get('h2').text()).toBe('Bodeguera o bodeguero')
    expect(wrapper.text()).toContain('12 por revisar')
    expect(wrapper.text()).toContain('Activa. 1 aceptada.')
    const params = { id: '855517d1-28ab-4a1a-a3c4-48aae4044226' }
    const links = wrapper.findAllComponents(RouterLinkStub)
    expect(links.map((link) => [link.text(), link.props('to')])).toEqual([
      ['Bodeguera o bodeguero', { name: 'employer.job.edit', params }],
      ['Revisar postulantes de Bodeguera o bodeguero', { name: 'employer.applicants', params }],
    ])
  })

  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [12, 3],
  ])('con %i por revisar dibuja %i mitades', (pending, halves) => {
    expect(mountJob(pending).findAll('[aria-hidden="true"] > *')).toHaveLength(halves)
  })
})
