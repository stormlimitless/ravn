import { z } from 'zod'
import type { Automation, AutomationRun, Campaign, Contact, Event, List, ListMembership, Segment, SegmentSnapshot, WebhookDelivery, WebhookEndpoint } from '@prisma/client'
import { SLUG_PATTERN, type TemplateWithVersion } from '@/lib/email/templates'
import type { ListWithCounts } from '@/lib/contacts/lists'
import { rateOf, type CampaignStats } from '@/lib/campaigns/stats'
import type { RunCounts } from '@/lib/automations/automations'
import { parseSteps, triggerOf, type Step } from '@/lib/automations/schemas'

export const MESSAGE_SUMMARY = {
  id: true, to: true, cc: true, bcc: true, from: true, fromName: true, replyTo: true, subject: true, state: true,
  tags: true, metadata: true, templateVersionId: true, sesMessageId: true, error: true,
  queuedAt: true, sentAt: true, deliveredAt: true, failedAt: true, createdAt: true, campaignId: true, contactId: true, scheduledFor: true,
} as const

export const TemplateBodySchema = z.object({
  name: z.string().min(1).max(100),
  subject: z.string().min(1).max(998),
  html: z.string().min(1).max(2_000_000),
  text: z.string().max(2_000_000).nullable().optional(),
  sampleData: z.record(z.string(), z.unknown()).nullable().optional(),
})

export const TemplateCreateSchema = TemplateBodySchema.extend({
  slug: z.string().regex(SLUG_PATTERN, 'Slug must be lowercase letters, digits and hyphens').max(100),
})

export function templateView(t: TemplateWithVersion) {
  const v = t.currentVersion
  return { id: t.id, slug: t.slug, name: t.name, version: v.version, subject: v.subject, html: v.html, text: v.text, sampleData: v.sampleData, createdAt: t.createdAt, updatedAt: t.updatedAt }
}

export function contactView(c: Contact & { memberships?: Array<ListMembership & { list: List }> }) {
  return {
    id: c.id,
    email: c.email,
    firstName: c.firstName,
    lastName: c.lastName,
    attributes: c.attributes,
    tags: c.tags,
    status: c.status,
    source: c.source,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    ...(c.memberships ? { lists: c.memberships.map((m) => ({ slug: m.list.slug, name: m.list.name, status: m.status, subscribedAt: m.subscribedAt, unsubscribedAt: m.unsubscribedAt })) } : {}),
  }
}

export function listView(l: ListWithCounts) {
  return { id: l.id, name: l.name, slug: l.slug, description: l.description, doubleOptIn: l.doubleOptIn, subscribed: l.subscribed, unsubscribed: l.unsubscribed, pending: l.pending, createdAt: l.createdAt, updatedAt: l.updatedAt }
}

export function campaignView(c: Campaign, stats: CampaignStats) {
  const rates = {
    delivered: rateOf(stats.delivered, stats.sent),
    opened: rateOf(stats.opened, stats.sent),
    clicked: rateOf(stats.clicked, stats.sent),
    bounced: rateOf(stats.bounced, stats.sent),
    complained: rateOf(stats.complained, stats.sent),
    unsubscribed: rateOf(stats.unsubscribed, stats.sent),
  }
  return {
    id: c.id, name: c.name, subject: c.subject, from: c.from, fromName: c.fromName, replyTo: c.replyTo, listId: c.listId, segmentId: c.segmentId, tagFilter: c.tagFilter, templateId: c.templateId,
    state: c.state, pausedReason: c.pausedReason, recipientCount: c.recipientCount, skippedCount: c.skippedCount,
    abTest: c.testPercent === null ? null : { subjects: [c.subject, ...c.testSubjects], percent: c.testPercent, metric: c.testMetric, hours: c.testHours, endsAt: c.testEndsAt, winner: c.testWinner },
    engagedFirst: c.engagedFirst, restReleasedAt: c.restReleasedAt,
    scheduledAt: c.scheduledAt, startedAt: c.startedAt, completedAt: c.completedAt, createdAt: c.createdAt, updatedAt: c.updatedAt,
    stats: { ...stats, rates },
  }
}

export function eventView(e: Event & { contact?: { email: string } }) {
  return { id: e.id, contactId: e.contactId, ...(e.contact ? { email: e.contact.email } : {}), name: e.name, properties: e.properties, occurredAt: e.occurredAt, createdAt: e.createdAt }
}

// A webhook step's signing secret is a credential like an endpoint's, so the API says only whether one is set.
function stepView(step: Step) {
  if (step.type !== 'webhook') return step
  return { type: step.type, url: step.url, signed: !!step.secret }
}

export function automationView(a: Automation, counts: RunCounts, opts: { steps?: boolean } = {}) {
  const steps = parseSteps(a.steps)
  return {
    id: a.id,
    name: a.name,
    state: a.state,
    trigger: triggerOf(a),
    reentry: a.reentry,
    stepCount: steps.length,
    ...(opts.steps ? { steps: steps.map(stepView) } : {}),
    activatedAt: a.activatedAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    runs: counts,
  }
}

// An older schema version can leave a run's snapshot unparseable by the current StepSchema; the run
// itself is still valid, so every reader degrades rather than throwing. An unparseable snapshot is
// still usually an array of steps whose shape drifted, and its length is the honest count — reporting
// 0 would contradict a stepIndex the run really reached.
export function stepCountOf(stepsSnapshot: unknown): number {
  try {
    return parseSteps(stepsSnapshot).length
  } catch {
    return Array.isArray(stepsSnapshot) ? stepsSnapshot.length : 0
  }
}

// A run's path records where it moved to, so the steps it actually visited are the first step
// followed by each destination. A destination equal to the step count is the end of the automation
// rather than a step, and would otherwise be shown as a step number that does not exist.
export function visitedSteps(path: number[], stepCount: number): number[] {
  if (path.length === 0) return []
  // A count of 0 is stepCountOf giving up on an unreadable snapshot, not an automation with no
  // steps: nothing is known about which destinations are real, so showing the path it recorded
  // beats hiding it from exactly the degraded run an operator most needs to read.
  if (stepCount === 0) return [0, ...path]
  return [0, ...path].filter((index) => index < stepCount)
}

export function runView(r: AutomationRun & { contact: { id: string; email: string }; automation: { id: string; name: string } }) {
  return {
    id: r.id,
    automationId: r.automation.id,
    automationName: r.automation.name,
    contactId: r.contact.id,
    email: r.contact.email,
    state: r.state,
    stepIndex: r.stepIndex,
    path: r.path,
    stepCount: stepCountOf(r.stepsSnapshot),
    nextAt: r.nextAt,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    stopReason: r.stopReason,
    error: r.error,
  }
}

export function webhookEndpointView(e: WebhookEndpoint) {
  return {
    id: e.id,
    url: e.url,
    description: e.description,
    events: e.events,
    state: e.state,
    failureCount: e.failureCount,
    lastError: e.lastError,
    disabledAt: e.disabledAt,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }
}

export function webhookDeliveryView(d: WebhookDelivery) {
  return {
    id: d.id,
    endpointId: d.endpointId,
    eventType: d.eventType,
    state: d.state,
    attempts: d.attempts,
    responseStatus: d.responseStatus,
    error: d.error,
    deliveredAt: d.deliveredAt,
    createdAt: d.createdAt,
  }
}

// memberCount is null rather than 0 for an untracked segment: nothing is stored for one, and a zero
// would read as "nobody matches" instead of "nobody is counting".
export function segmentView(s: Segment, memberCount: number | null = null) {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    filter: s.filter,
    tracked: s.tracked,
    memberCount: s.tracked ? memberCount ?? 0 : null,
    lastSweptAt: s.lastSweptAt,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }
}

export function segmentSnapshotView(s: SegmentSnapshot) {
  return { at: s.at, size: s.size, entered: s.entered, exited: s.exited }
}
