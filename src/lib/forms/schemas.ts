import { z } from 'zod'

export const FormFieldsSchema = z.object({
  collectFirstName: z.boolean().default(false),
  collectLastName: z.boolean().default(false),
  tags: z.array(z.string().min(1).max(64)).max(20).default([]),
})

export type FormFields = z.infer<typeof FormFieldsSchema>

export const FormInputSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and hyphens only.'),
  name: z.string().min(1).max(200),
  status: z.enum(['draft', 'published']),
  heading: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().default(null),
  fields: FormFieldsSchema,
  listId: z.string().min(1).nullable().default(null),
  redirectUrl: z.url().max(2000).nullable().default(null),
  submitLabel: z.string().min(1).max(60).default('Subscribe'),
})

export type FormInput = z.infer<typeof FormInputSchema>

export function parseFormFields(json: unknown): FormFields {
  return FormFieldsSchema.parse(json)
}
