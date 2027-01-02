import { z } from 'zod'
import {
  CandidateEducationViewSchema,
  CandidateExperienceViewSchema,
  CandidateForEmployerSchema,
  ComunaCodeSchema,
  JobCategorySchema,
} from '../common'
import { EmployerProfileInputSchema } from '../employer'
import { optional, optionalText, requiredText } from '../employer/fields'

export const MAX_SKILLS = 20

function withoutRepeated(skills: string[]): string[] {
  const seen = new Set<string>()
  return skills.filter((skill) => {
    const key = skill.toLowerCase()
    return !seen.has(key) && seen.add(key)
  })
}

const skill = requiredText(40)
  // El formulario las separa por comas: una con coma quedaría partida al volver a guardar.
  .refine((value) => !value.includes(','), 'Escribe una habilidad sin comas.')
  // Postgres no guarda un emoji partido dentro de un arreglo: sin esto la API respondería 500.
  .refine((value) => !/\p{Surrogate}/u.test(value), 'La habilidad tiene un carácter inválido.')

export const CandidateProfileInputSchema = z.object({
  firstName: requiredText(80),
  lastName: requiredText(80),
  phone: EmployerProfileInputSchema.shape.phone,
  city: optionalText(100),
  region: optionalText(100),
  country: optionalText(100),
  comunaCode: optional(ComunaCodeSchema),
  profession: optionalText(120),
  areaOfInterest: optional(JobCategorySchema),
  skills: z
    .array(skill)
    .max(MAX_SKILLS, `Agrega hasta ${MAX_SKILLS} habilidades.`)
    .default([])
    .transform(withoutRepeated),
  bio: optionalText(2000),
})
export type CandidateProfileInput = z.infer<typeof CandidateProfileInputSchema>

// Un año mal escrito, como 0202, pasa por fecha válida, y Postgres no guarda el año 0.
const date = z.iso
  .date({ error: 'Escribe una fecha válida.', abort: true })
  .refine((value) => value >= '1900-01-01', 'Escribe una fecha desde 1900.')
  // No se compara con hoy: hay quien ya firmó y parte el mes siguiente.
  .refine((value) => Number(value.slice(0, 4)) <= new Date().getFullYear() + 10, 'Revisa el año.')

const period = { startDate: date, endDate: optional(date) }

function endsAfterStart({ startDate, endDate }: { startDate: string; endDate: string | null }) {
  return endDate === null || endDate >= startDate
}

const END_BEFORE_START = {
  path: ['endDate'],
  error: 'El término no puede ser anterior al inicio.',
}

export const ExperienceInputSchema = z
  .object({
    company: requiredText(120),
    position: requiredText(120),
    ...period,
    description: optionalText(2000),
  })
  .refine(endsAfterStart, END_BEFORE_START)
export type ExperienceInput = z.infer<typeof ExperienceInputSchema>

export const EducationInputSchema = z
  .object({
    institution: requiredText(120),
    degree: requiredText(120),
    field: optionalText(120),
    ...period,
  })
  .refine(endsAfterStart, END_BEFORE_START)
export type EducationInput = z.infer<typeof EducationInputSchema>

export const ExperienceSchema = CandidateExperienceViewSchema
export type Experience = z.infer<typeof ExperienceSchema>
export const EducationSchema = CandidateEducationViewSchema
export type Education = z.infer<typeof EducationSchema>

// Lo que el candidato ve de sí mismo: lo que verá la empresa más su teléfono y su comuna (C-09).
export const CandidateProfileSchema = CandidateForEmployerSchema.extend({
  phone: z.string().nullable(),
  comunaCode: z.string().nullable(),
})
export type CandidateProfile = z.infer<typeof CandidateProfileSchema>
