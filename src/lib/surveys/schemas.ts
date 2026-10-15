import { z } from 'zod'

const BaseQuestion = { id: z.string().min(1), label: z.string().min(1).max(300), required: z.boolean().default(false) }

export const SurveyQuestionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), ...BaseQuestion }),
  z.object({ type: z.literal('choice'), ...BaseQuestion, options: z.array(z.string().min(1).max(200)).min(2).max(10) }),
  z.object({ type: z.literal('rating'), ...BaseQuestion }),
])

export type SurveyQuestion = z.infer<typeof SurveyQuestionSchema>
export type SurveyQuestionType = SurveyQuestion['type']

export const SurveyQuestionsSchema = z.array(SurveyQuestionSchema).max(30)

export const SurveyInputSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and hyphens only.'),
  name: z.string().min(1).max(200),
  status: z.enum(['draft', 'published']),
  heading: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().default(null),
  collectEmail: z.boolean().default(true),
  questions: SurveyQuestionsSchema,
  thankYouMessage: z.string().max(500).nullable().default(null),
})

export type SurveyInput = z.infer<typeof SurveyInputSchema>

export function parseSurveyQuestions(json: unknown): SurveyQuestion[] {
  return SurveyQuestionsSchema.parse(json)
}

export const QUESTION_LABELS: Record<SurveyQuestionType, string> = {
  text: 'Short answer',
  choice: 'Multiple choice',
  rating: 'Rating (1–5)',
}

let counter = 0
function nextId(): string {
  counter += 1
  return `q${Date.now().toString(36)}${counter}`
}

export function blankQuestion(type: SurveyQuestionType): SurveyQuestion {
  const base = { id: nextId(), label: '', required: false }
  if (type === 'choice') return { type, ...base, options: ['Option 1', 'Option 2'] }
  return { type, ...base }
}
