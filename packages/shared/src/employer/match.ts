import { z } from 'zod'

export const CreateMatchSchema = z.object({ applicationId: z.uuid() })
export type CreateMatchInput = z.infer<typeof CreateMatchSchema>

// Llega como query. El cursor es el nextCursor de la página anterior.
export const MatchesQuerySchema = z.object({ cursor: z.uuid().optional() })
export type MatchesQuery = z.infer<typeof MatchesQuerySchema>
