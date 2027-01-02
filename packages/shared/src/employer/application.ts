import { z } from 'zod'
import { ApplicationStatusSchema, ReviewDecisionSchema } from '../common'

// Llega como query. El cursor es el nextCursor de la página anterior.
export const ApplicantsQuerySchema = z.object({
  status: ApplicationStatusSchema.optional(),
  cursor: z.string().optional(),
})
export type ApplicantsQuery = z.infer<typeof ApplicantsQuerySchema>

export const ReviewInputSchema = z.object({ decision: ReviewDecisionSchema })
export type ReviewInput = z.infer<typeof ReviewInputSchema>
