import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { AudienceFilter } from '@/lib/contacts/audience'
import type { Db } from '@/lib/contacts/memberships'
import { compileFilter } from '@/lib/segments/compile'
import { parseFilter, type Filter } from '@/lib/segments/schemas'

export const MERGE_TAGS = ['*|FNAME|*', '*|LNAME|*', '*|EMAIL|*'] as const
export type MergeTag = (typeof MERGE_TAGS)[number]
export type ExcludeKind = 'none' | 'tag' | 'segment'

// The checklist collects more than the Campaign table has columns for: there is no excludeTagFilter,
// excludeSegmentId, previewText or to-personalization column and the schema is frozen. Rather than
// overload a targeting column that the send path reads literally, these ride along inside the
// campaign's own `html` as a base64 comment — the same trick `blocks.ts` already uses to carry block
// structure with no schema change, and equally invisible to an email client.
export type CampaignSetup = {
  previewText: string
  excludeKind: ExcludeKind
  excludeValue: string
  personalizeTo: boolean
  toMergeTag: MergeTag
}

export const DEFAULT_SETUP: CampaignSetup = { previewText: '', excludeKind: 'none', excludeValue: '', personalizeTo: false, toMergeTag: '*|FNAME|*' }

// The leading whitespace is part of the match so writing, stripping and writing again cannot leave a
// growing stack of blank lines behind in the campaign html.
const SETUP_RE = /\n?[ \t]*<!--ravn-setup:([A-Za-z0-9+/=]*)-->/
const PREHEADER_RE = /\n?[ \t]*<!--ravn-preheader-->[\s\S]*?<!--\/ravn-preheader-->/

function toBase64(s: string): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(s, 'utf-8').toString('base64')
  return btoa(unescape(encodeURIComponent(s)))
}

function fromBase64(b: string): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(b, 'base64').toString('utf-8')
  return decodeURIComponent(escape(atob(b)))
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

export function readSetup(html: string | null): CampaignSetup {
  const match = html?.match(SETUP_RE)
  if (!match) return { ...DEFAULT_SETUP }
  try {
    const raw = JSON.parse(fromBase64(match[1])) as Record<string, unknown>
    const kind = str(raw.excludeKind, 'none')
    const tag = str(raw.toMergeTag, DEFAULT_SETUP.toMergeTag)
    return {
      previewText: str(raw.previewText, ''),
      excludeKind: kind === 'tag' || kind === 'segment' ? kind : 'none',
      excludeValue: str(raw.excludeValue, ''),
      personalizeTo: raw.personalizeTo === true,
      toMergeTag: (MERGE_TAGS as readonly string[]).includes(tag) ? (tag as MergeTag) : DEFAULT_SETUP.toMergeTag,
    }
  } catch {
    return { ...DEFAULT_SETUP }
  }
}

export function normalizeSetup(setup: CampaignSetup): CampaignSetup {
  // An exclusion with nothing selected is no exclusion at all; collapsing it here keeps the stored
  // marker, the recipient count and the send-time suppression from disagreeing.
  const value = setup.excludeValue.trim()
  return { ...setup, previewText: setup.previewText.trim(), excludeKind: value ? setup.excludeKind : 'none', excludeValue: value && setup.excludeKind !== 'none' ? value : '' }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function stripSetup(html: string): string {
  return html.replace(SETUP_RE, '').replace(PREHEADER_RE, '')
}

// The preheader is emitted as real markup as well as data so the preview text actually reaches an
// inbox; both halves are fenced by comments so the next write replaces rather than stacks them.
export function writeSetup(html: string, setup: CampaignSetup): string {
  const normalized = normalizeSetup(setup)
  const clean = stripSetup(html)
  const marker = `<!--ravn-setup:${toBase64(JSON.stringify(normalized))}-->`
  const preheader = normalized.previewText
    ? `<!--ravn-preheader--><div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(normalized.previewText)}</div><!--/ravn-preheader-->`
    : ''
  const body = clean.match(/<body[^>]*>/i)
  if (!body) return `${marker}${preheader}\n${clean}`
  const at = (body.index ?? 0) + body[0].length
  return `${clean.slice(0, at)}\n    ${marker}${preheader}${clean.slice(at)}`
}

export type Exclusion = { kind: 'tag'; tag: string } | { kind: 'segment'; filter: Filter }
export type TargetingFilter = AudienceFilter & { exclude: Exclusion | null }

// COALESCE is load-bearing: a compiled condition on a missing attribute evaluates to NULL, and under
// SQL's three-valued logic `NOT NULL` is NULL, which would drop the very contacts the exclusion is
// supposed to keep. Treating "unknown" as "does not match" mirrors how compileFilter already reads
// inside a WHERE clause.
function excludePredicate(exclude: Exclusion): Prisma.Sql {
  const predicate = exclude.kind === 'tag' ? Prisma.sql`c.tags @> ARRAY[${exclude.tag}]::text[]` : compileFilter(exclude.filter)
  return Prisma.sql`COALESCE(${predicate}, FALSE)`
}

// A restatement of contacts/audience.ts `fromWhere` with one extra clause. AudienceFilter can only
// narrow (tag has / segment matches), and the filter language has no negation of an arbitrary
// filter, so "do not send to <segment>" cannot be folded into the existing shape. `mode` picks which
// side of the exclusion the caller wants: the recipients, or the contacts it removes.
function fromWhere(filter: TargetingFilter, mode: 'included' | 'excluded'): Prisma.Sql {
  const exclusion =
    filter.exclude === null
      ? mode === 'included'
        ? Prisma.sql`TRUE`
        : Prisma.sql`FALSE`
      : mode === 'included'
        ? Prisma.sql`NOT (${excludePredicate(filter.exclude)})`
        : excludePredicate(filter.exclude)
  return Prisma.sql`
    FROM "Contact" c
    JOIN "ListMembership" m ON m."contactId" = c.id AND m."listId" = ${filter.listId} AND m."organizationId" = ${filter.organizationId} AND m.status = 'subscribed'
    WHERE c."organizationId" = ${filter.organizationId}
      AND c.status = 'active'
      AND (${filter.tagFilter}::text IS NULL OR c.tags @> ARRAY[${filter.tagFilter}]::text[])
      AND ${filter.segmentFilter === null ? Prisma.sql`TRUE` : compileFilter(filter.segmentFilter)}
      AND NOT EXISTS (SELECT 1 FROM "Suppression" s WHERE s."organizationId" = c."organizationId" AND s.email = c.email)
      AND ${exclusion}`
}

export async function countTargetedAudience(filter: TargetingFilter, db: Db = prisma): Promise<number> {
  const rows = await db.$queryRaw<Array<{ count: number }>>(Prisma.sql`SELECT COUNT(*)::int AS count ${fromWhere(filter, 'included')}`)
  return rows[0]?.count ?? 0
}

// The contacts the "Do not send to" choice removes, keyset-paged like audiencePage so a large
// exclusion can be materialised without loading the whole set at once.
export async function excludedAudiencePage(filter: TargetingFilter, opts: { after: string | null; limit: number }, db: Db = prisma): Promise<string[]> {
  if (filter.exclude === null) return []
  const rows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT c.id
    ${fromWhere(filter, 'excluded')}
      AND (${opts.after}::text IS NULL OR c.id > ${opts.after})
    ORDER BY c.id
    LIMIT ${opts.limit}`)
  return rows.map((r) => r.id)
}

export function exclusionLabel(exclude: Exclusion | null, segmentName?: string): string | null {
  if (!exclude) return null
  return exclude.kind === 'tag' ? `tag ${exclude.tag}` : `segment ${segmentName ?? 'selected'}`
}

// Records why a contact never got a message. Read back by `clearTargetExclusions` so changing the
// choice and sending again cannot leave yesterday's exclusion in place.
export const EXCLUSION_REASON_PREFIX = 'excluded_by_target:'

export async function resolveTargeting(
  organizationId: string,
  campaign: { listId: string; tagFilter: string | null; segmentId: string | null },
  setup: CampaignSetup,
  deps: { getSegment: (organizationId: string, id: string) => Promise<{ filter: unknown } | null> },
): Promise<TargetingFilter> {
  const include = campaign.segmentId ? await deps.getSegment(organizationId, campaign.segmentId) : null
  let exclude: Exclusion | null = null
  if (setup.excludeKind === 'tag' && setup.excludeValue) exclude = { kind: 'tag', tag: setup.excludeValue }
  if (setup.excludeKind === 'segment' && setup.excludeValue) {
    const segment = await deps.getSegment(organizationId, setup.excludeValue)
    if (segment) exclude = { kind: 'segment', filter: parseFilter(segment.filter) }
  }
  return {
    organizationId,
    listId: campaign.listId,
    tagFilter: campaign.tagFilter,
    segmentFilter: include ? parseFilter(include.filter) : null,
    exclude,
  }
}
