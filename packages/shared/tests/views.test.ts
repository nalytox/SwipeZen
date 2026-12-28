import { describe, expect, it } from 'vitest'
import {
  ApplicationForEmployerSchema,
  CandidateForEmployerSchema,
  EmployerPublicSchema,
  JobOfferCardSchema,
  JobOfferPublicSchema,
  MatchDetailSchema,
  MatchSummarySchema,
  paginated,
} from '../src/common'

const id = '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69'
const at = '2026-12-17T10:00:00.000Z'

const employer = {
  id,
  companyName: 'Acme',
  description: null,
  city: 'Rancagua',
  country: 'Chile',
  website: null,
  logoFileId: null,
  imageFileId: null,
  imageShape: null,
}

const candidate = {
  id,
  firstName: 'Ana',
  lastName: 'Pérez',
  city: 'Rancagua',
  region: null,
  country: 'Chile',
  profession: 'Ingeniera',
  areaOfInterest: null,
  skills: ['TypeScript'],
  bio: null,
  photoFileId: null,
  experiences: [
    {
      id,
      company: 'Acme',
      position: 'Dev',
      startDate: '2020-01-01',
      endDate: null,
      description: null,
    },
  ],
  educations: [
    {
      id,
      institution: 'UOH',
      degree: 'Ing',
      field: null,
      startDate: '2015-03-01',
      endDate: '2020-01-01',
    },
  ],
}

const card = {
  id,
  title: 'Dev',
  companyName: 'Acme',
  logoFileId: null,
  companyImageFileId: null,
  companyImageShape: null,
  imageFileId: null,
  location: 'Rancagua',
  modality: 'REMOTE',
  contractType: 'Indefinido',
  category: 'TI',
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  summary: 'Resumen',
  publishedAt: at,
}

const offer = {
  ...card,
  workSchedule: 'Completa',
  experienceLevel: '1 a 3 años',
  educationLevel: 'Técnicos',
  language: 'Inglés',
  isInclusive: true,
  sectionExperience: 'Dos años',
  sectionProfile: 'Perfil',
  sectionResponsibilities: 'Tareas',
  sectionBenefits: null,
  employer,
  questions: [{ id, text: '¿Por qué?', position: 0, isRequired: true }],
}

describe('vistas C-03', () => {
  it('EmployerPublic acepta lo válido y rechaza contactEmail o phone', () => {
    expect(EmployerPublicSchema.safeParse(employer).success).toBe(true)
    expect(EmployerPublicSchema.safeParse({ ...employer, contactEmail: 'a@b.cl' }).success).toBe(
      false,
    )
    expect(EmployerPublicSchema.safeParse({ ...employer, phone: '1' }).success).toBe(false)
  })

  it('CandidateForEmployer rechaza email y phone', () => {
    expect(CandidateForEmployerSchema.safeParse(candidate).success).toBe(true)
    expect(CandidateForEmployerSchema.safeParse({ ...candidate, phone: '1' }).success).toBe(false)
    expect(CandidateForEmployerSchema.safeParse({ ...candidate, email: 'a@b.cl' }).success).toBe(
      false,
    )
  })

  it('JobOfferCard valida modalidad y fecha', () => {
    expect(JobOfferCardSchema.safeParse(card).success).toBe(true)
    expect(JobOfferCardSchema.safeParse({ ...card, modality: 'MARS' }).success).toBe(false)
    expect(JobOfferCardSchema.safeParse({ ...card, publishedAt: 'ayer' }).success).toBe(false)
  })

  it('la imagen de la empresa viene con su forma, en su ficha y en la tarjeta (D-028)', () => {
    for (const shape of ['WIDE', 'SQUARE']) {
      const profile = { ...employer, imageFileId: id, imageShape: shape }
      expect(EmployerPublicSchema.parse(profile)).toEqual(profile)
      const withImage = { ...card, companyImageFileId: id, companyImageShape: shape }
      expect(JobOfferCardSchema.parse(withImage)).toEqual(withImage)
    }
    expect(EmployerPublicSchema.safeParse({ ...employer, imageShape: 'ROUND' }).success).toBe(false)
    expect(JobOfferCardSchema.safeParse({ ...card, companyImageShape: 'ROUND' }).success).toBe(
      false,
    )
  })

  it('JobOfferPublic incluye empleador público y preguntas', () => {
    expect(JobOfferPublicSchema.parse(offer)).toEqual(offer)
    expect(
      JobOfferPublicSchema.safeParse({ ...offer, employer: { ...employer, phone: '1' } }).success,
    ).toBe(false)
    for (const key of ['sectionExperience', 'sectionProfile', 'sectionResponsibilities']) {
      expect(JobOfferPublicSchema.safeParse({ ...offer, [key]: null }).success).toBe(false)
    }
  })

  it('JobOfferPublic lee una oferta anterior a D-028, con contrato libre y sin los campos nuevos', () => {
    const old = {
      ...offer,
      contractType: 'Plazo fijo, 6 meses',
      workSchedule: null,
      experienceLevel: null,
      educationLevel: null,
      language: null,
      isInclusive: false,
    }
    expect(JobOfferPublicSchema.parse(old)).toEqual(old)
  })

  it('JobOfferPublic muestra lo que quedó guardado aunque su opción ya no esté en la lista', () => {
    const renamed = {
      ...offer,
      workSchedule: 'Media jornada',
      experienceLevel: '2 años',
      educationLevel: 'Postgrado',
      language: 'Francés',
    }
    expect(JobOfferPublicSchema.parse(renamed)).toEqual(renamed)
  })

  it('ApplicationForEmployer', () => {
    const app = {
      id,
      status: 'PENDING',
      submittedAt: at,
      decidedAt: null,
      coverLetter: null,
      resumeFileId: id,
      answers: [{ questionId: id, questionText: '¿Por qué?', answer: true }],
      candidate,
      jobOffer: { id, title: 'Dev' },
    }
    expect(ApplicationForEmployerSchema.safeParse(app).success).toBe(true)
    expect(
      ApplicationForEmployerSchema.safeParse({ ...app, candidate: { ...candidate, phone: '1' } })
        .success,
    ).toBe(false)
    expect(
      ApplicationForEmployerSchema.safeParse({
        ...app,
        answers: [{ questionId: id, questionText: '¿Por qué?', answer: 'Porque sí' }],
      }).success,
    ).toBe(false)
  })

  it('MatchSummary y MatchDetail', () => {
    const summary = {
      id,
      createdAt: at,
      applicationId: id,
      jobOffer: { id, title: 'Dev' },
      counterpart: { name: 'Ana', avatarFileId: null },
    }
    expect(MatchSummarySchema.safeParse(summary).success).toBe(true)
    expect(MatchSummarySchema.safeParse({ ...summary, applicationId: undefined }).success).toBe(
      false,
    )
    const detail = { ...summary, counterpartContact: { email: 'a@b.cl', phone: null } }
    expect(MatchDetailSchema.safeParse(detail).success).toBe(true)
    expect(MatchDetailSchema.safeParse(summary).success).toBe(false)
  })

  it('MatchDetail acepta email null cuando la empresa no tiene contact_email (D-020)', () => {
    const detail = {
      id,
      createdAt: at,
      applicationId: id,
      jobOffer: { id, title: 'Dev' },
      counterpart: { name: 'Acme', avatarFileId: null },
      counterpartContact: { email: null, phone: '+56 9 0000 0000' },
    }
    expect(MatchDetailSchema.safeParse(detail).success).toBe(true)
    expect(
      MatchDetailSchema.safeParse({ ...detail, counterpartContact: { phone: null } }).success,
    ).toBe(false)
  })

  it('paginated', () => {
    const schema = paginated(MatchSummarySchema.shape.id)
    expect(schema.safeParse({ items: [id], nextCursor: null }).success).toBe(true)
    expect(schema.safeParse({ items: [id] }).success).toBe(false)
  })
})
