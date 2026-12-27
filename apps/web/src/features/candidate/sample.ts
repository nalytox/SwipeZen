import type { ApplicationForCandidate, JobOfferCard, MatchDetail } from '@swipzen/shared/common'

// Invented people, companies and contacts, only until each screen calls its endpoint.

function offerCard(
  offer: Pick<JobOfferCard, 'id' | 'title' | 'companyName' | 'location' | 'modality'>,
): JobOfferCard {
  return {
    ...offer,
    logoFileId: null,
    companyImageFileId: null,
    companyImageShape: null,
    imageFileId: null,
    contractType: 'Indefinido',
    category: 'Administración',
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    summary: 'Oferta de ejemplo.',
    publishedAt: '2026-12-01T12:00:00.000Z',
  }
}

export const SAMPLE_APPLICATIONS: ApplicationForCandidate[] = [
  {
    id: '5d19b1f7-12c5-4533-83cf-9508df22dec9',
    status: 'ACCEPTED',
    submittedAt: '2026-12-16T14:00:00.000Z',
    decidedAt: '2026-12-21T16:00:00.000Z',
    jobOffer: offerCard({
      id: 'ae1bfaf6-b1d0-4a99-b096-d550d3ae094c',
      title: 'Desarrollo web para comercio electrónico',
      companyName: 'Mercado Quilla',
      location: 'Puerto Lumen',
      modality: 'HYBRID',
    }),
  },
  {
    id: '6d887303-7982-4c45-9522-66d5ac9d13aa',
    status: 'PENDING',
    submittedAt: '2026-12-19T15:00:00.000Z',
    decidedAt: null,
    jobOffer: offerCard({
      id: 'daf09239-e910-44c0-9ab4-43e06591fd94',
      title: 'Soporte técnico de aplicaciones',
      companyName: 'Cooperativa Río Claro',
      location: 'Ciudad Arcilla',
      modality: 'ONSITE',
    }),
  },
  {
    id: '80f4b6f7-35e2-49d6-add7-f2bbfb3241d8',
    status: 'MATCH',
    submittedAt: '2026-12-08T13:00:00.000Z',
    decidedAt: '2026-12-12T17:00:00.000Z',
    jobOffer: offerCard({
      id: 'd70ecf62-ef84-4b38-a2a5-f34dd1f43f85',
      title: 'Desarrollo frontend para educación',
      companyName: 'Aula Cometa',
      location: 'Remoto',
      modality: 'REMOTE',
    }),
  },
  {
    id: 'a3ced7f7-dc69-47ac-ac6b-b00f81d84eaf',
    status: 'REJECTED',
    submittedAt: '2026-12-05T13:00:00.000Z',
    decidedAt: '2026-12-10T18:00:00.000Z',
    jobOffer: offerCard({
      id: 'f26db970-344c-4fa6-85b8-640b2d526088',
      title: 'Maquetación de boletines',
      companyName: 'Editorial Tinta Nube',
      location: 'Valle Sereno',
      modality: 'HYBRID',
    }),
  },
  {
    id: '9360dccd-17de-4372-b8ef-e249a57c05a4',
    status: 'WITHDRAWN',
    submittedAt: '2026-12-03T13:00:00.000Z',
    decidedAt: null,
    jobOffer: offerCard({
      id: '1689eab0-bfab-40c9-9e13-9aed6673c06e',
      title: 'Administración de sitios web',
      companyName: 'Hotel Bruma del Sur',
      location: 'Puerto Lumen',
      modality: 'ONSITE',
    }),
  },
]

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
