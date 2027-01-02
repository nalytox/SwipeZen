import { z } from 'zod'
import {
  ApplicationStatusSchema,
  ComunaCodeSchema,
  ContractTypeSchema,
  EducationLevelSchema,
  ExperienceLevelSchema,
  JobCategorySchema,
  JobOfferPublicSchema,
  JobStatusSchema,
  LanguageSchema,
  MODALITIES,
  WorkScheduleSchema,
} from '../common'
import { optional, optionalText, requiredText } from './fields'

const salary = optional(
  z
    .int('Escribe un monto entero, sin decimales.')
    .positive('El sueldo tiene que ser mayor que cero.')
    .max(1_000_000_000, 'El sueldo es demasiado alto.'),
)

const currency = optional(
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Usa el código de tres letras, por ejemplo CLP.'),
)

export const JobOfferInputSchema = z
  .object({
    title: requiredText(120),
    // En null, la API usa el nombre del perfil.
    companyName: optionalText(120),
    location: requiredText(120),
    comunaCode: optional(ComunaCodeSchema),
    modality: z.enum(MODALITIES, 'Elige una modalidad.'),
    contractType: ContractTypeSchema,
    workSchedule: WorkScheduleSchema,
    experienceLevel: ExperienceLevelSchema,
    educationLevel: optional(EducationLevelSchema),
    language: optional(LanguageSchema),
    isInclusive: z.boolean().default(false),
    category: JobCategorySchema,
    salaryMin: salary,
    salaryMax: salary,
    salaryCurrency: currency,
    summary: requiredText(300),
    sectionExperience: requiredText(3000),
    sectionProfile: requiredText(3000),
    sectionResponsibilities: requiredText(3000),
    sectionBenefits: optionalText(3000),
  })
  .refine((job) => !job.salaryMin || !job.salaryMax || job.salaryMin <= job.salaryMax, {
    path: ['salaryMax'],
    error: 'El sueldo máximo no puede ser menor que el mínimo.',
  })
  .refine((job) => (!job.salaryMin && !job.salaryMax) || job.salaryCurrency, {
    path: ['salaryCurrency'],
    error: 'Indica la moneda del sueldo.',
  })
  .refine((job) => job.modality === 'REMOTE' || job.comunaCode, {
    path: ['comunaCode'],
    error: 'Elige la comuna donde se trabaja.',
  })
export type JobOfferInput = z.infer<typeof JobOfferInputSchema>

export const JobOfferForEmployerSchema = JobOfferPublicSchema.omit({
  logoFileId: true,
  companyImageFileId: true,
  companyImageShape: true,
  employer: true,
}).extend({
  comunaCode: z.string().nullable(),
  status: JobStatusSchema,
  // Con una postulación, las preguntas ya no se pueden cambiar.
  areQuestionsLocked: z.boolean(),
})
export type JobOfferForEmployer = z.infer<typeof JobOfferForEmployerSchema>

// Una oferta en el panel. MATCH cuenta los Matches: cada uno es una postulación en ese estado.
export const JobOfferSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: JobStatusSchema,
  counts: z.record(ApplicationStatusSchema, z.int().nonnegative()),
})
export type JobOfferSummary = z.infer<typeof JobOfferSummarySchema>
