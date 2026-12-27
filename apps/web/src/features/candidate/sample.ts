import type {
  ApplicationForCandidate,
  EmployerPublic,
  JobOfferCard,
  JobOfferPublic,
  MatchDetail,
} from '@swipzen/shared/common'

// Invented people, companies and contacts, only until each screen calls its endpoint.

function employer(
  id: string,
  companyName: string,
  city: string,
  description: string,
): EmployerPublic {
  return {
    id,
    companyName,
    description,
    city,
    country: null,
    website: null,
    logoFileId: null,
    imageFileId: null,
    imageShape: null,
  }
}

export const SAMPLE_OFFERS: JobOfferPublic[] = [
  {
    id: 'b5b0a913-72c7-44d4-b707-e212297f25ea',
    title: 'Desarrollo frontend con Vue',
    companyName: 'Nubetrigo Software',
    logoFileId: null,
    companyImageFileId: null,
    companyImageShape: null,
    imageFileId: null,
    location: 'Ciudad Arcilla',
    modality: 'HYBRID',
    contractType: 'Indefinido',
    category: 'Tecnología',
    salaryMin: 1800,
    salaryMax: 2400,
    salaryCurrency: 'USD',
    summary:
      'Construirás pantallas para una app de reservas, con mentoría semanal y código bien revisado.',
    publishedAt: '2026-12-20T12:00:00.000Z',
    workSchedule: 'Completa',
    experienceLevel: '1 a 3 años',
    educationLevel: null,
    language: 'Inglés',
    isInclusive: false,
    sectionExperience:
      'Dos años o más construyendo interfaces web con Vue, React u otra herramienta parecida.',
    sectionProfile:
      'Te importa que las pantallas sean claras y accesibles, y pides ayuda cuando algo se traba.',
    sectionResponsibilities:
      'Desarrollar pantallas nuevas, escribir sus pruebas y revisar el código del resto del equipo.',
    sectionBenefits: 'Dos días en casa por semana, presupuesto para cursos y equipo a elección.',
    employer: employer(
      '4075f2bf-848a-4264-b2b0-8468658966c4',
      'Nubetrigo Software',
      'Ciudad Arcilla',
      'Equipo de veinte personas que crea herramientas de reservas para pequeños negocios.',
    ),
    questions: [
      {
        id: '63bddfc0-fa9b-4770-803d-b0dee8a55ad3',
        text: '¿Tienes al menos dos años de experiencia en desarrollo web?',
        position: 1,
        isRequired: true,
      },
      {
        id: '00a66d19-02b4-478a-b149-57c07ea11141',
        text: '¿Puedes ir a la oficina tres días por semana?',
        position: 2,
        isRequired: true,
      },
      {
        id: 'c10ed206-72be-4f95-8635-bab77f1ec9fb',
        text: '¿Tienes un portafolio en línea?',
        position: 3,
        isRequired: false,
      },
    ],
  },
  {
    id: '3211cea7-5045-44d2-8d88-8df3c52d580f',
    title: 'Analista de datos junior',
    companyName: 'Faro Austral Logística',
    logoFileId: null,
    companyImageFileId: null,
    companyImageShape: null,
    imageFileId: null,
    location: 'Puerto Lumen',
    modality: 'ONSITE',
    contractType: 'Plazo fijo',
    category: 'Datos',
    salaryMin: 1200,
    salaryMax: null,
    salaryCurrency: 'USD',
    summary: 'Medirás tiempos de entrega y armarás tableros para el equipo de operaciones.',
    publishedAt: '2026-12-18T09:30:00.000Z',
    workSchedule: 'Completa',
    experienceLevel: 'Sin experiencia',
    educationLevel: 'Técnicos',
    language: null,
    isInclusive: true,
    sectionExperience: 'No hace falta experiencia previa; valoramos prácticas o proyectos propios.',
    sectionProfile: 'Ordenas la información con facilidad y explicas los números en simple.',
    sectionResponsibilities:
      'Limpiar datos de entregas, mantener los tableros y preparar el informe semanal.',
    sectionBenefits: null,
    employer: employer(
      '3eb50526-43df-423a-8c9e-ed9f5e698d52',
      'Faro Austral Logística',
      'Puerto Lumen',
      'Transporte y bodegaje para comercios de la costa.',
    ),
    questions: [
      {
        id: '567cf9ab-3c6e-49f7-a3ff-1c624de89179',
        text: '¿Manejas hojas de cálculo con tablas dinámicas?',
        position: 1,
        isRequired: true,
      },
    ],
  },
  {
    id: 'c93a447c-6b11-4a91-8b49-5a27c923a951',
    title: 'Diseño de experiencia (UX)',
    companyName: 'Estudio Carambola',
    logoFileId: null,
    companyImageFileId: null,
    companyImageShape: null,
    imageFileId: null,
    location: 'Remoto (Latinoamérica)',
    modality: 'REMOTE',
    contractType: 'Indefinido',
    category: 'Diseño',
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    summary: 'Investigarás con usuarios y diseñarás flujos móviles para productos de salud.',
    publishedAt: '2026-12-15T15:00:00.000Z',
    workSchedule: 'Completa',
    experienceLevel: '3 a 5 años',
    educationLevel: 'Universitarios',
    language: null,
    isInclusive: false,
    sectionExperience: 'Tres años diseñando productos digitales, con al menos uno en móvil.',
    sectionProfile: 'Escuchas antes de proponer y sabes defender una decisión con evidencia.',
    sectionResponsibilities:
      'Entrevistar usuarios, prototipar y acompañar al equipo de desarrollo en la entrega.',
    sectionBenefits: 'Horario flexible y una semana de descanso para todo el estudio en julio.',
    employer: employer(
      '76a07034-e06b-4dab-8bfb-c2b7dc68bc7e',
      'Estudio Carambola',
      'Valle Sereno',
      'Estudio de diseño dedicado a la salud digital.',
    ),
    questions: [],
  },
]

export function findSampleOffer(id: string): JobOfferPublic | undefined {
  return SAMPLE_OFFERS.find((offer) => offer.id === id)
}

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

// Local until A2.2 defines the current resume.
export const SAMPLE_PROFILE: { resume: { originalName: string } | null } = {
  resume: { originalName: 'cv-ana-ejemplo.pdf' },
}
