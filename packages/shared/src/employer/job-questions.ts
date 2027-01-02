import { z } from 'zod'
import { requiredText } from './fields'

// D-011.
export const MAX_JOB_QUESTIONS = 10

export const JobQuestionsInputSchema = z.object({
  questions: z
    .array(z.object({ text: requiredText(200), isRequired: z.boolean().default(true) }))
    .max(MAX_JOB_QUESTIONS, `Agrega hasta ${MAX_JOB_QUESTIONS} preguntas.`),
})
export type JobQuestionsInput = z.infer<typeof JobQuestionsInputSchema>
