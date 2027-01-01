import { z } from 'zod'
import { ApplicationStatusSchema } from '../common'

// Llega como query. El cursor es el nextCursor de la página anterior.
export const ApplicantsQuerySchema = z.object({
  status: ApplicationStatusSchema.optional(),
  cursor: z.string().optional(),
})
export type ApplicantsQuery = z.infer<typeof ApplicantsQuerySchema>
