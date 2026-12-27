import type {
  ApplicationForEmployer,
  ApplicationStatus,
  JobStatus,
  MatchDetail,
} from '@swipzen/shared/common'

// Invented people and companies. Each screen drops its import when its card connects the API.

export type JobPanelItem = {
  id: string
  title: string
  status: JobStatus
  counts: Record<ApplicationStatus, number>
}

const FRONTEND_JOB = {
  id: '855517d1-28ab-4a1a-a3c4-48aae4044226',
  title: 'Desarrolladora o desarrollador frontend Vue',
}
const SUPPORT_JOB = {
  id: 'e51bfb9d-9cf9-4867-aaa3-b0a2f774bd4f',
  title: 'Especialista en soporte a clientes',
}

const FRONTEND_QUESTIONS = [
  {
    questionId: '41295b6b-4b09-4d94-afb5-5ce231ed3d46',
    questionText: '¿Tienes al menos dos años de experiencia con Vue?',
  },
  {
    questionId: '781af8a7-9ad2-485d-9667-58506d71eaed',
    questionText: '¿Puedes ir a la oficina dos días por semana?',
  },
  {
    questionId: '25be3651-f10d-4f82-a660-7007ee14d691',
    questionText: '¿Has trabajado con pruebas automatizadas?',
  },
]
const SUPPORT_QUESTIONS = [
  {
    questionId: '4aa6af3c-6325-4ab1-b1a1-ce86df3c4caa',
    questionText: '¿Puedes trabajar un sábado al mes?',
  },
]

function answer(questions: typeof FRONTEND_QUESTIONS, answers: boolean[]) {
  return questions.map((question, index) => ({ ...question, answer: answers[index] ?? false }))
}

export const SAMPLE_APPLICANTS: ApplicationForEmployer[] = [
  {
    id: '65f568c7-89cc-40f5-87ea-8648584fb5d6',
    status: 'PENDING',
    submittedAt: '2026-12-18T14:20:00.000Z',
    decidedAt: null,
    coverLetter:
      'Me interesa su producto porque trabajé tres años en la recepción de un hotel antes de programar. Conozco de cerca los problemas que resuelven y me gustaría construir pantallas que ahorren tiempo a quienes atienden.',
    resumeFileId: '71817530-36b8-4ddd-acca-a96c06d8620e',
    answers: answer(FRONTEND_QUESTIONS, [true, true, true]),
    candidate: {
      id: 'd3bd6c09-c40b-447d-980f-100f5ec0c235',
      firstName: 'Maira',
      lastName: 'Solbrisa',
      city: 'Ciudad Arcilla',
      region: 'Valle Norte',
      country: 'Costa Lumbre',
      profession: 'Desarrolladora frontend',
      areaOfInterest: 'Tecnología',
      skills: ['Vue', 'TypeScript', 'Accesibilidad', 'Vitest'],
      bio: 'Desarrollo interfaces claras y accesibles. Disfruto revisar código en equipo y simplificar pantallas que crecieron de más.',
      photoFileId: null,
      experiences: [
        {
          id: 'fcb086e0-3621-498c-a0c8-ff4676751b7b',
          company: 'Taller Digital Cometa',
          position: 'Desarrolladora frontend',
          startDate: '2024-03-01',
          endDate: null,
          description:
            'Mantengo el panel de ventas en Vue y migré sus formularios a componentes con pruebas.',
        },
        {
          id: '671ada7b-55c0-4f66-af66-892ea2cf8979',
          company: 'Hostal Piedra Clara',
          position: 'Recepcionista',
          startDate: '2020-06-01',
          endDate: '2023-08-31',
          description: null,
        },
      ],
      educations: [
        {
          id: 'c00546d2-30e8-4433-bbaa-bfb8bc1b7711',
          institution: 'Instituto Técnico Alborada',
          degree: 'Técnica en programación',
          field: 'Desarrollo web',
          startDate: '2022-03-01',
          endDate: '2023-12-15',
        },
      ],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: '59f254e4-da28-4eb7-8001-787686cf2b17',
    status: 'PENDING',
    submittedAt: '2026-12-19T09:05:00.000Z',
    decidedAt: null,
    coverLetter: null,
    resumeFileId: 'cf25f3d3-a4ad-41c7-bec9-4c25d24b8522',
    answers: answer(FRONTEND_QUESTIONS, [false, true, true]),
    candidate: {
      id: 'cfddbdf8-ad7d-4db7-ae08-089811248a21',
      firstName: 'Teo',
      lastName: 'Marlunar',
      city: 'Puerto Lumen',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Desarrollador web junior',
      areaOfInterest: 'Tecnología',
      skills: ['JavaScript', 'React', 'CSS'],
      bio: 'Vengo del diseño gráfico y llevo un año programando. Aprendo rápido y cuido los detalles visuales.',
      photoFileId: null,
      experiences: [
        {
          id: '9059533d-e2bc-46bc-8899-d576e62aecbc',
          company: 'Imprenta Tinta Viva',
          position: 'Diseñador gráfico',
          startDate: '2021-01-01',
          endDate: '2025-10-31',
          description: 'Diseñé catálogos y armé el sitio web de la imprenta.',
        },
      ],
      educations: [],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: '3945f3fc-fa5c-43b9-845f-efa8f40dddf4',
    status: 'PENDING',
    submittedAt: '2026-12-20T17:45:00.000Z',
    decidedAt: null,
    coverLetter:
      'Busco un equipo pequeño donde pueda participar en las decisiones de producto y también guiar a personas con menos experiencia.',
    resumeFileId: 'e35a994b-cf00-40e6-b94d-fa9c2c880ba8',
    answers: answer(FRONTEND_QUESTIONS, [true, false, true]),
    candidate: {
      id: 'c93c1270-67aa-490f-925e-649d785bf9bb',
      firstName: 'Irune',
      lastName: 'Valdecielo',
      city: 'Villa Serena',
      region: 'Sierra Baja',
      country: 'Costa Lumbre',
      profession: 'Ingeniera de software',
      areaOfInterest: 'Tecnología',
      skills: ['Vue', 'Node.js', 'PostgreSQL', 'Mentoría'],
      bio: null,
      photoFileId: null,
      experiences: [
        {
          id: 'e136596d-d693-4cc6-ba1c-a5469f8272fe',
          company: 'Cooperativa Río Pixel',
          position: 'Líder de frontend',
          startDate: '2022-05-01',
          endDate: null,
          description: 'Coordino a cuatro personas y defino la arquitectura de la web.',
        },
      ],
      educations: [
        {
          id: '8d84c5f4-510f-41d5-828b-0f59299bd124',
          institution: 'Universidad del Faro Azul',
          degree: 'Ingeniería en informática',
          field: null,
          startDate: '2015-03-01',
          endDate: '2020-11-30',
        },
      ],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: 'a51e7016-d9e2-4b6c-9f44-681615338ef8',
    status: 'ACCEPTED',
    submittedAt: '2026-12-15T11:00:00.000Z',
    decidedAt: '2026-12-17T10:30:00.000Z',
    coverLetter: 'Me gustaría aportar mi experiencia en aplicaciones de turismo.',
    resumeFileId: '2d55c40b-c261-465c-b0e8-c8767b11ce65',
    answers: answer(FRONTEND_QUESTIONS, [true, true, false]),
    candidate: {
      id: 'caa10a62-51c7-4f25-ac9f-42962051bfc4',
      firstName: 'Dario',
      lastName: 'Fontenube',
      city: 'Ciudad Arcilla',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Desarrollador frontend',
      areaOfInterest: 'Tecnología',
      skills: ['Vue', 'Pinia', 'Tailwind'],
      bio: 'Cinco años construyendo aplicaciones para agencias de viaje.',
      photoFileId: null,
      experiences: [
        {
          id: '896e6ce7-9393-4135-9214-77dacf475d44',
          company: 'Viajes Nube Alta',
          position: 'Desarrollador frontend',
          startDate: '2021-02-01',
          endDate: null,
          description: null,
        },
      ],
      educations: [],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: '602e989a-ed69-4c8f-9b82-0db449ba4512',
    status: 'REJECTED',
    submittedAt: '2026-12-14T08:15:00.000Z',
    decidedAt: '2026-12-16T15:00:00.000Z',
    coverLetter: null,
    resumeFileId: 'b4ac7049-ebdf-4fc7-b509-b4c63f68523c',
    answers: answer(FRONTEND_QUESTIONS, [false, false, false]),
    candidate: {
      id: '7421a1a2-132b-4bf1-979d-52196928796d',
      firstName: 'Olmo',
      lastName: 'Pedraluz',
      city: 'Valle Brisa',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Técnico en redes',
      areaOfInterest: 'Infraestructura',
      skills: ['Redes', 'Linux'],
      bio: null,
      photoFileId: null,
      experiences: [],
      educations: [
        {
          id: '61080e2d-0e8e-4c42-8439-58355cf4d70c',
          institution: 'Instituto Técnico Alborada',
          degree: 'Técnico en redes',
          field: null,
          startDate: '2023-03-01',
          endDate: '2025-12-12',
        },
      ],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: '780e080b-a618-440e-8fe9-e0f7765471a8',
    status: 'MATCH',
    submittedAt: '2026-12-12T13:40:00.000Z',
    decidedAt: '2026-12-13T09:00:00.000Z',
    coverLetter: 'Sigo su trabajo hace tiempo y me encantaría sumarme al equipo.',
    resumeFileId: '26923648-50fe-410d-a126-663723775d34',
    answers: answer(FRONTEND_QUESTIONS, [true, true, true]),
    candidate: {
      id: '1bfeb4ab-3888-48e7-a229-5a0bc3ebe496',
      firstName: 'Nerea',
      lastName: 'Campoluz',
      city: 'Ciudad Arcilla',
      region: 'Valle Norte',
      country: 'Costa Lumbre',
      profession: 'Desarrolladora web',
      areaOfInterest: 'Tecnología',
      skills: ['Vue', 'TypeScript', 'Playwright'],
      bio: 'Me especializo en calidad de interfaces y pruebas de punta a punta.',
      photoFileId: null,
      experiences: [
        {
          id: '383fd487-ef04-48dd-9001-472d91bbc93d',
          company: 'Librería Papel de Luna',
          position: 'Desarrolladora web',
          startDate: '2022-09-01',
          endDate: null,
          description: 'Responsable de la tienda en línea.',
        },
      ],
      educations: [],
    },
    jobOffer: FRONTEND_JOB,
  },
  {
    id: 'd1cbeedc-dc1e-4f7c-b1d3-fc818b8a0982',
    status: 'MATCH',
    submittedAt: '2026-12-08T10:10:00.000Z',
    decidedAt: '2026-12-09T12:00:00.000Z',
    coverLetter: null,
    resumeFileId: '4592bfeb-f8ae-437f-adf0-1d6a738841aa',
    answers: answer(SUPPORT_QUESTIONS, [true]),
    candidate: {
      id: '8b04338f-f336-4432-8edb-4b669d07be1e',
      firstName: 'Bruno',
      lastName: 'Altamarea',
      city: 'Puerto Lumen',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Agente de soporte',
      areaOfInterest: 'Atención al cliente',
      skills: ['Atención telefónica', 'Redacción'],
      bio: 'Paciencia y respuestas claras.',
      photoFileId: null,
      experiences: [
        {
          id: '17221078-f9d7-47bb-a9b7-6df6e9577773',
          company: 'Telefonía Caracola',
          position: 'Agente de soporte',
          startDate: '2023-01-01',
          endDate: '2026-09-30',
          description: null,
        },
      ],
      educations: [],
    },
    jobOffer: SUPPORT_JOB,
  },
  {
    id: '190f5561-587c-43e4-9aab-bed0a62ffbec',
    status: 'WITHDRAWN',
    submittedAt: '2026-12-07T16:25:00.000Z',
    decidedAt: null,
    coverLetter: null,
    resumeFileId: 'd3cbcce1-85e1-4288-85b4-82ebe2ff4645',
    answers: answer(SUPPORT_QUESTIONS, [false]),
    candidate: {
      id: '8e7d3913-35cd-4915-af87-e6b3c3eef151',
      firstName: 'Salma',
      lastName: 'Riocobre',
      city: 'Villa Serena',
      region: null,
      country: 'Costa Lumbre',
      profession: 'Asistente administrativa',
      areaOfInterest: 'Administración',
      skills: ['Organización', 'Hojas de cálculo'],
      bio: null,
      photoFileId: null,
      experiences: [],
      educations: [],
    },
    jobOffer: SUPPORT_JOB,
  },
]

function countByStatus(jobId: string): Record<ApplicationStatus, number> {
  const counts = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 }
  for (const { jobOffer, status } of SAMPLE_APPLICANTS) if (jobOffer.id === jobId) counts[status]++
  return counts
}

const JOBS: Omit<JobPanelItem, 'counts'>[] = [
  { ...FRONTEND_JOB, status: 'ACTIVE' },
  { ...SUPPORT_JOB, status: 'PAUSED' },
  {
    id: 'c17722b5-396c-4aee-bb18-f974af621624',
    title: 'Diseñadora o diseñador de producto',
    status: 'DRAFT',
  },
  {
    id: 'f439196f-380d-474c-9cb9-c743703d1327',
    title: 'Practicante de marketing',
    status: 'CLOSED',
  },
]

export const SAMPLE_JOBS: JobPanelItem[] = JOBS.map((job) => ({
  ...job,
  counts: countByStatus(job.id),
}))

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
