import { z } from 'zod'
import {
  ComunaCodeSchema,
  ContractTypeSchema,
  EducationLevelSchema,
  ExperienceLevelSchema,
  JobCategorySchema,
  JobOfferCardSchema,
  LANGUAGES,
  ModalitySchema,
  SwipeDirectionSchema,
  WorkScheduleSchema,
} from '../common'

const salaryFrom = z
  .string()
  .regex(/^\d+$/, 'Escribe el sueldo solo con números.')
  .transform(Number)
  .pipe(
    z
      .int()
      .positive('El sueldo tiene que ser mayor que cero.')
      .max(1_000_000_000, 'El sueldo es demasiado alto.'),
  )

const salaryCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Usa el código de tres letras, por ejemplo CLP.')

// Postgres no guarda el año 0: sin este mínimo la API respondería 500.
export const InstantSchema = z.iso
  .datetime({ error: 'Usa una fecha y hora válidas, en UTC.', abort: true })
  .refine((value) => value >= '1900', 'Usa una fecha desde 1900.')

const flag = z.enum(['true', 'false']).transform((value) => value === 'true')

export const DISTANCES_KM = [5, 10, 25, 50, 100] as const
export type DistanceKm = (typeof DISTANCES_KM)[number]

const distanceKm = z
  .enum(DISTANCES_KM.map(String), 'Elige una distancia de la lista.')
  .transform(Number)
  .pipe(z.literal(DISTANCES_KM))

// NONE busca las ofertas que no piden otro idioma.
export const LanguageFilterSchema = z.enum([...LANGUAGES, 'NONE'], 'Elige un idioma de la lista.')
export type LanguageFilter = z.infer<typeof LanguageFilterSchema>

// Llega como query: todo es texto, y un valor repetido es una lista.
export const FeedFiltersSchema = z
  .object({
    modality: z
      .preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(ModalitySchema))
      .optional(),
    category: JobCategorySchema.optional(),
    salaryFrom: salaryFrom.optional(),
    salaryCurrency: salaryCurrency.optional(),
    withSalary: flag.optional(),
    publishedAfter: InstantSchema.optional(),
    distanceKm: distanceKm.optional(),
    comunaCode: ComunaCodeSchema.optional(),
    workSchedule: WorkScheduleSchema.optional(),
    contractType: ContractTypeSchema.optional(),
    experienceLevel: ExperienceLevelSchema.optional(),
    educationLevel: EducationLevelSchema.optional(),
    language: LanguageFilterSchema.optional(),
    inclusive: flag.optional(),
    hideCurrentEmployer: flag.optional(),
  })
  .refine((filters) => !filters.salaryFrom || filters.salaryCurrency, {
    path: ['salaryCurrency'],
    error: 'Indica la moneda del sueldo.',
  })
  .refine((filters) => !filters.distanceKm || filters.comunaCode, {
    path: ['comunaCode'],
    error: 'Indica desde qué comuna medir la distancia.',
  })
export type FeedFilters = z.infer<typeof FeedFiltersSchema>

export const FeedQuerySchema = FeedFiltersSchema.safeExtend({ cursor: z.string().optional() })
export type FeedQuery = z.infer<typeof FeedQuerySchema>

export const FeedCountSchema = z.object({ count: z.int().nonnegative() })
export type FeedCount = z.infer<typeof FeedCountSchema>

export const SwipeInputSchema = z.object({ direction: SwipeDirectionSchema })
export type SwipeInput = z.infer<typeof SwipeInputSchema>

// Una oferta que le interesó y a la que aún no postula. Si ya no está abierta, solo se puede quitar.
export const PendingOfferSchema = z.object({ offer: JobOfferCardSchema, isOpen: z.boolean() })
export type PendingOffer = z.infer<typeof PendingOfferSchema>
