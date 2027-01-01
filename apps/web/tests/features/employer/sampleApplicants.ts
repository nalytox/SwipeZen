import type { ApplicationForEmployer } from '@swipzen/shared/common'

// Invented people, to answer for the API in the tests.

const FRONTEND_JOB = {
  id: '855517d1-28ab-4a1a-a3c4-48aae4044226',
  title: 'Desarrolladora o desarrollador frontend Vue',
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
]
