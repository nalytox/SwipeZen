import {
  JobQuestionsInputSchema,
  type JobOfferForEmployer,
  type JobQuestionsInput,
} from '@swipzen/shared/employer'

// The error goes with its draft, so it follows it when moved.
export type DraftQuestion = { key: number; text: string; isRequired: boolean; error?: string }

let lastKey = 0

export function newDraft(text = '', isRequired = true): DraftQuestion {
  return { key: ++lastKey, text, isRequired }
}

export function toDrafts(questions: JobOfferForEmployer['questions']): DraftQuestion[] {
  return questions.map(({ text, isRequired }) => newDraft(text, isRequired))
}

// The order of the list is the order of the questions.
export function haveChanged(
  drafts: DraftQuestion[],
  saved: JobOfferForEmployer['questions'],
): boolean {
  return (
    drafts.length !== saved.length ||
    drafts.some(({ text, isRequired }, index) => {
      const question = saved[index]
      return text.trim() !== question?.text || isRequired !== question.isRequired
    })
  )
}

export function checkQuestions(drafts: DraftQuestion[]): {
  input?: JobQuestionsInput
  drafts: DraftQuestion[]
} {
  const { data, error } = JobQuestionsInputSchema.safeParse({
    questions: drafts.map(({ text, isRequired }) => ({ text, isRequired })),
  })
  const errorOf = (index: number) => error?.issues.find(({ path }) => path[1] === index)?.message
  return {
    input: data,
    drafts: drafts.map((draft, index) => ({ ...draft, error: errorOf(index) })),
  }
}
