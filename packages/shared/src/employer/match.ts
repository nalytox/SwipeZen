import { z } from 'zod'

export const CreateMatchSchema = z.object({ applicationId: z.uuid() })
export type CreateMatchInput = z.infer<typeof CreateMatchSchema>

// Llega como query. El cursor es el nextCursor de la página anterior, pedida con la misma oferta.
export const MatchesQuerySchema = z.object({
  cursor: z.uuid().optional(),
  jobOfferId: z.uuid().optional(),
})
export type MatchesQuery = z.infer<typeof MatchesQuerySchema>
