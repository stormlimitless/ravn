import { z } from 'zod'

export const TemplateRenderSchema = z.object({ data: z.record(z.string(), z.unknown()).default({}) })

export const ContactUnsubscribeSchema = z.object({ list: z.string().min(1).max(100).optional() })

export const ListCreateSchema = z.object({ name: z.string().min(1).max(100), slug: z.string().min(1).max(100).optional(), description: z.string().max(500).nullable().optional() })

export const ListSubscribeSchema = z.object({ email: z.email().max(320) })

export const SuppressionCreateSchema = z.object({ email: z.email(), reason: z.enum(['manual', 'hardBounce', 'complaint']).default('manual') })
