import { z } from 'zod'
import { EVENT_NAME } from '@/lib/events/name'

export const MAX_FILTER_DEPTH = 3
export const MAX_FILTER_CONDITIONS = 20

const ATTRIBUTE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,2}$/
const NUMERIC_VALUE = /^-?[0-9]+(\.[0-9]+)?$/
const NUMERIC_OPS = ['gt', 'gte', 'lt', 'lte'] as const
const EXISTENCE_OPS = ['exists', 'not_exists'] as const

const days = z.number().int().min(1).max(3650)
const text = z.string().min(1).max(200)

const AttributeCondition = z
  .object({
    kind: z.literal('attribute'),
    path: z.string().regex(ATTRIBUTE_PATH, 'An attribute path is up to three dotted identifiers'),
    op: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'exists', 'not_exists']),
    value: z.string().max(200).optional(),
  })
  .superRefine((c, ctx) => {
    const existence = (EXISTENCE_OPS as readonly string[]).includes(c.op)
    if (existence && c.value !== undefined) ctx.addIssue({ code: 'custom', message: 'exists and not_exists take no value', path: ['value'] })
    if (!existence && c.value === undefined) ctx.addIssue({ code: 'custom', message: 'This operator needs a value', path: ['value'] })
    // A non-numeric bound parameter would raise on the ::numeric cast rather than simply fail to match.
    if ((NUMERIC_OPS as readonly string[]).includes(c.op) && c.value !== undefined && !NUMERIC_VALUE.test(c.value)) {
      ctx.addIssue({ code: 'custom', message: 'A numeric comparison needs a numeric value', path: ['value'] })
    }
  })

const TagCondition = z.object({ kind: z.literal('tag'), op: z.enum(['has', 'not_has']), value: text })
const ListCondition = z.object({ kind: z.literal('list'), op: z.enum(['subscribed', 'not_subscribed']), listId: z.string().min(1).max(64) })
const StatusCondition = z.object({
  kind: z.literal('status'),
  value: z
    .array(z.enum(['active', 'unsubscribed', 'bounced', 'complained', 'inactive']))
    .min(1)
    .transform((v) => [...new Set(v)]),
})
const CreatedCondition = z.union([
  z.object({ kind: z.literal('created'), op: z.enum(['before', 'after']), at: z.iso.datetime() }),
  z.object({ kind: z.literal('created'), op: z.literal('within_days'), days }),
])
const EventCondition = z.object({
  kind: z.literal('event'),
  op: z.enum(['did', 'not_did']),
  name: z.string().regex(EVENT_NAME, 'Event names are lowercase letters, digits, underscores and dots, starting with a letter'),
  withinDays: days.nullable().default(null),
  atLeast: z.number().int().min(1).max(1000).default(1),
})
const EngagementCondition = z.object({
  kind: z.literal('engagement'),
  op: z.enum(['opened', 'clicked']),
  negate: z.boolean().default(false),
  withinDays: days,
})

export const ConditionSchema = z.union([AttributeCondition, TagCondition, ListCondition, StatusCondition, CreatedCondition, EventCondition, EngagementCondition])
export type Condition = z.infer<typeof ConditionSchema>

export type Filter = { all: Node[] } | { any: Node[] }
export type Node = Filter | Condition

export const NodeSchema: z.ZodType<Node> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(NodeSchema) }).strict(),
    z.object({ any: z.array(NodeSchema) }).strict(),
    ConditionSchema,
  ]),
) as z.ZodType<Node>

function isGroup(node: Node): node is Filter {
  return 'all' in node || 'any' in node
}

function branchesOf(group: Filter): Node[] {
  return 'all' in group ? group.all : group.any
}

function depthOf(node: Node): number {
  if (!isGroup(node)) return 0
  return 1 + Math.max(0, ...branchesOf(node).map(depthOf))
}

function conditionsIn(node: Node): number {
  return isGroup(node) ? branchesOf(node).reduce((n, child) => n + conditionsIn(child), 0) : 1
}

export const FilterSchema: z.ZodType<Filter> = NodeSchema.superRefine((node, ctx) => {
  if (!isGroup(node)) {
    ctx.addIssue({ code: 'custom', message: 'A filter must be an all or any group' })
    return
  }
  if (depthOf(node) > MAX_FILTER_DEPTH) ctx.addIssue({ code: 'custom', message: `A filter may nest at most ${MAX_FILTER_DEPTH} levels deep` })
  if (conditionsIn(node) > MAX_FILTER_CONDITIONS) ctx.addIssue({ code: 'custom', message: `A filter may hold at most ${MAX_FILTER_CONDITIONS} conditions` })
}) as z.ZodType<Filter>

export const SegmentInputSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(100).optional(),
  filter: FilterSchema,
})

export type SegmentInput = z.infer<typeof SegmentInputSchema>

export function parseFilter(json: unknown): Filter {
  return FilterSchema.parse(json)
}
