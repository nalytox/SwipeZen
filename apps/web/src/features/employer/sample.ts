import type { MatchDetail } from '@swipzen/shared/common'

// Invented people and companies. Each screen drops its import when its card connects the API.

const FRONTEND_JOB = {
  id: '855517d1-28ab-4a1a-a3c4-48aae4044226',
  title: 'Desarrolladora o desarrollador frontend Vue',
}
const SUPPORT_JOB = {
  id: 'e51bfb9d-9cf9-4867-aaa3-b0a2f774bd4f',
  title: 'Especialista en soporte a clientes',
}

export const SAMPLE_MATCHES: MatchDetail[] = [
  {
    id: '1f0ff8e4-bf87-4ff0-a1b5-a3a1f6541c71',
    createdAt: '2026-12-14T18:00:00.000Z',
    jobOffer: FRONTEND_JOB,
    counterpart: { name: 'Nerea Campoluz', avatarFileId: null },
    counterpartContact: { email: 'nerea.campoluz@example.com', phone: '+1 202 555 0142' },
  },
  {
    id: '24d7a2ef-b210-458e-b60e-03cb50d1e215',
    createdAt: '2026-12-10T09:30:00.000Z',
    jobOffer: SUPPORT_JOB,
    counterpart: { name: 'Bruno Altamarea', avatarFileId: null },
    counterpartContact: { email: 'bruno.altamarea@example.com', phone: null },
  },
]
