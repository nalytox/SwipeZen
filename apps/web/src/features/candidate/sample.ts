import type { MatchDetail } from '@swipzen/shared/common'

// Invented companies and contacts, only until the screen calls its endpoint.
// The phones use the 555-01xx range, reserved for fiction.
export const SAMPLE_MATCHES: MatchDetail[] = [
  {
    id: '26272b80-7c2c-4cd9-ac29-5ca7acd8cf03',
    createdAt: '2026-12-13T12:00:00.000Z',
    jobOffer: {
      id: 'd70ecf62-ef84-4b38-a2a5-f34dd1f43f85',
      title: 'Desarrollo frontend para educación',
    },
    counterpart: { name: 'Aula Cometa', avatarFileId: null },
    counterpartContact: { email: 'aula.cometa@example.com', phone: '+1 202 555 0143' },
  },
  {
    id: '000898bf-14c5-4480-be4b-94c3ff70a4c6',
    createdAt: '2026-12-06T12:00:00.000Z',
    jobOffer: {
      id: '8a03d231-a0a2-4679-b7c4-fff2669067e7',
      title: 'Interfaz para reservas de canchas',
    },
    counterpart: { name: 'Club Sauce Alto', avatarFileId: null },
    counterpartContact: { email: null, phone: '+1 202 555 0178' },
  },
  {
    id: 'ebf4c7ff-41eb-44ca-a6b4-ad610238896a',
    createdAt: '2026-11-28T12:00:00.000Z',
    jobOffer: {
      id: '2d68cef6-2c0c-430f-80d4-2996192eea85',
      title: 'Sitio web para feria de libros',
    },
    counterpart: { name: 'Fundación Hoja Suelta', avatarFileId: null },
    counterpartContact: { email: null, phone: null },
  },
]
