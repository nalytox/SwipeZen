import { z } from 'zod'

export const MatchSummarySchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  applicationId: z.uuid(),
  jobOffer: z.object({ id: z.uuid(), title: z.string() }),
  counterpart: z.object({ name: z.string(), avatarFileId: z.uuid().nullable() }),
})
export type MatchSummary = z.infer<typeof MatchSummarySchema>

export const MatchDetailSchema = MatchSummarySchema.extend({
  counterpartContact: z.object({ email: z.string().nullable(), phone: z.string().nullable() }),
})
export type MatchDetail = z.infer<typeof MatchDetailSchema>
