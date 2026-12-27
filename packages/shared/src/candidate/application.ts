import { z } from 'zod'
import { ApplicationStatusSchema } from '../common'
import { optionalText } from '../employer/fields'

export const COVER_LETTER_MAX = 2000

export const ApplicationAnswerSchema = z.object({ questionId: z.uuid(), answer: z.boolean() })
export type ApplicationAnswer = z.infer<typeof ApplicationAnswerSchema>

export const ApplicationInputSchema = z.object({
  jobOfferId: z.uuid(),
  // Una oferta tiene hasta 10 preguntas (D-011).
  answers: z
    .array(ApplicationAnswerSchema)
    .max(10, 'Una oferta tiene hasta 10 preguntas.')
    .refine(
      (answers) => new Set(answers.map(({ questionId }) => questionId)).size === answers.length,
      'Responde cada pregunta una sola vez.',
    ),
  coverLetter: optionalText(COVER_LETTER_MAX),
})
export type ApplicationInput = z.infer<typeof ApplicationInputSchema>

export const ApplicationsQuerySchema = z.object({ status: ApplicationStatusSchema.optional() })
export type ApplicationsQuery = z.infer<typeof ApplicationsQuerySchema>
