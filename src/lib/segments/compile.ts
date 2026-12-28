import { Prisma } from '@prisma/client'
import type { Condition, Filter, Node } from './schemas'

// The alias is fixed rather than a parameter: an identifier cannot be bound, so a caller-supplied one
// would be the only string in this module reaching SQL as text. Callers must alias Contact as `c`.
const TRUE = Prisma.sql`TRUE`
const FALSE = Prisma.sql`FALSE`

function attributeText(path: string): Prisma.Sql {
  const segments = path.split('.').map((s) => Prisma.sql`${s}`)
  return Prisma.sql`jsonb_extract_path_text(c.attributes, ${Prisma.join(segments, ', ')})`
}

function attributeJson(path: string): Prisma.Sql {
  const segments = path.split('.').map((s) => Prisma.sql`${s}`)
  return Prisma.sql`jsonb_extract_path(c.attributes, ${Prisma.join(segments, ', ')})`
}

function since(days: number): Prisma.Sql {
  return Prisma.sql`now() - (${days})::int * interval '1 day'`
}

function attribute(c: Extract<Condition, { kind: 'attribute' }>): Prisma.Sql {
  const text = attributeText(c.path)
  switch (c.op) {
    case 'exists':
      return Prisma.sql`${attributeJson(c.path)} IS NOT NULL`
    case 'not_exists':
      return Prisma.sql`${attributeJson(c.path)} IS NULL`
    case 'eq':
      return Prisma.sql`${text} = ${c.value}`
    case 'ne':
      return Prisma.sql`${text} IS DISTINCT FROM ${c.value}`
    case 'contains':
      return Prisma.sql`${text} ILIKE '%' || ${c.value} || '%'`
    default: {
      // Guarded so a stored value that is not a number yields no match rather than raising for the whole
      // query. The dot needs two backslashes: this is a template literal, so one is eaten before Postgres
      // ever sees the regex, and an unescaped dot would admit "3 4" and raise on the cast it guards.
      // CASE rather than AND because Postgres does not promise to evaluate AND left to right.
      const numeric = Prisma.sql`${text} ~ '^-?[0-9]+(\\.[0-9]+)?$'`
      const lhs = Prisma.sql`${text}::numeric`
      const rhs = Prisma.sql`${c.value}::numeric`
      if (c.op === 'gt') return Prisma.sql`(CASE WHEN ${numeric} THEN ${lhs} > ${rhs} ELSE false END)`
      if (c.op === 'gte') return Prisma.sql`(CASE WHEN ${numeric} THEN ${lhs} >= ${rhs} ELSE false END)`
      if (c.op === 'lt') return Prisma.sql`(CASE WHEN ${numeric} THEN ${lhs} < ${rhs} ELSE false END)`
      return Prisma.sql`(CASE WHEN ${numeric} THEN ${lhs} <= ${rhs} ELSE false END)`
    }
  }
}

function condition(c: Condition): Prisma.Sql {
  switch (c.kind) {
    case 'attribute':
      return attribute(c)
    case 'tag': {
      const has = Prisma.sql`c.tags @> ARRAY[${c.value}]::text[]`
      return c.op === 'has' ? has : Prisma.sql`NOT (${has})`
    }
    case 'list': {
      const subscribed = Prisma.sql`EXISTS (SELECT 1 FROM "ListMembership" lm WHERE lm."contactId" = c.id AND lm."listId" = ${c.listId} AND lm.status = 'subscribed')`
      return c.op === 'subscribed' ? subscribed : Prisma.sql`NOT (${subscribed})`
    }
    case 'status': {
      const values = c.value.map((v) => Prisma.sql`${v}::"ContactStatus"`)
      return Prisma.sql`c.status IN (${Prisma.join(values, ', ')})`
    }
    case 'created':
      if (c.op === 'within_days') return Prisma.sql`c."createdAt" > ${since(c.days)}`
      return c.op === 'before' ? Prisma.sql`c."createdAt" < ${new Date(c.at)}` : Prisma.sql`c."createdAt" > ${new Date(c.at)}`
    case 'event': {
      const window = c.withinDays === null ? Prisma.empty : Prisma.sql` AND e."occurredAt" > ${since(c.withinDays)}`
      const count = Prisma.sql`(SELECT COUNT(*) FROM "Event" e WHERE e."contactId" = c.id AND e."organizationId" = c."organizationId" AND e.name = ${c.name}${window})`
      return c.op === 'did' ? Prisma.sql`${count} >= ${c.atLeast}` : Prisma.sql`${count} < ${c.atLeast}`
    }
    default: {
      const type = c.op === 'opened' ? 'open' : 'click'
      const count = Prisma.sql`(SELECT COUNT(*) FROM "Message" m JOIN "MessageEvent" me ON me."messageId" = m.id WHERE m."contactId" = c.id AND me.type = ${type}::"MessageEventType" AND NOT me.automated AND me."occurredAt" > ${since(c.withinDays)})`
      return c.negate ? Prisma.sql`${count} = 0` : Prisma.sql`${count} > 0`
    }
  }
}

function isGroup(node: Node): node is Filter {
  return 'all' in node || 'any' in node
}

function compileNode(node: Node): Prisma.Sql {
  if (!isGroup(node)) return condition(node)
  const [branches, joiner, empty] = 'all' in node ? [node.all, ' AND ', TRUE] : [node.any, ' OR ', FALSE]
  if (branches.length === 0) return empty
  return Prisma.sql`(${Prisma.join(branches.map(compileNode), joiner)})`
}

export function compileFilter(filter: Filter): Prisma.Sql {
  return Prisma.sql`(${compileNode(filter)})`
}
