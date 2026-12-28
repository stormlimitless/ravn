import { z } from 'zod'
import {
  AutomationState,
  CampaignState,
  ContactSource,
  ContactStatus,
  IdentityStatus,
  IdentityType,
  MembershipStatus,
  MessageEventType,
  MessageState,
  Reentry,
  RunState,
  SuppressionReason,
  WebhookDeliveryState,
  WebhookEndpointState,
} from '@prisma/client'
import type { ApiScope } from '@/lib/auth/scopes'
import type { listTemplates } from '@/lib/email/templates'
import type { RenderResult } from '@/lib/email/render'
import type { SegmentContact } from '@/lib/segments/segments'
import type { SegmentMember } from '@/lib/segments/membership'
import { SendInputSchema } from '@/lib/email/send'
import { ContactInputSchema } from '@/lib/contacts/contacts'
import { EventInputSchema } from '@/lib/events/events'
import { ConditionSchema, FilterSchema, NodeSchema, SegmentInputSchema } from '@/lib/segments/schemas'
import { StepSchema, TriggerSchema, WebhookStepSchema } from '@/lib/automations/schemas'
import { ContactUnsubscribeSchema, ListCreateSchema, ListSubscribeSchema, SuppressionCreateSchema, TemplateRenderSchema } from './schemas'
import {
  automationView,
  campaignView,
  contactView,
  eventView,
  listView,
  MESSAGE_SUMMARY,
  runView,
  segmentSnapshotView,
  segmentView,
  TemplateBodySchema,
  TemplateCreateSchema,
  templateView,
  webhookDeliveryView,
  webhookEndpointView,
} from './views'

// Each response shape is checked against the view that produces it, so a field added to a view
// without being documented here fails the typecheck.
type Shape<T> = { [K in keyof T]-?: z.ZodType }
type View<F extends (...args: never[]) => unknown> = Shape<ReturnType<F>>

const registry = z.registry<{ id: string }>()

function named<T extends z.ZodType>(id: string, schema: T): T {
  registry.add(schema, { id })
  return schema
}

// Coerced so a test can parse a JSON response with the same schema; the document renders it as a date-time string.
const timestamp = z.coerce.date()
const id = z.string()

const ErrorSchema = named('Error', z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }) }))

named('SegmentCondition', ConditionSchema)
named('SegmentNode', NodeSchema)
named('SegmentFilter', FilterSchema)
// Read back, a webhook step shows whether it signs its requests, never its secret (stepView).
const AutomationStep = named(
  'AutomationStep',
  z.union([
    ...(StepSchema.options.filter((o) => o !== WebhookStepSchema) as unknown as [z.ZodType, ...z.ZodType[]]),
    z.object({ type: z.literal('webhook'), url: z.string(), signed: z.boolean() }),
  ]),
)
named('AutomationTrigger', TriggerSchema)

const MessageSummary = named(
  'MessageSummary',
  z.object({
    id,
    to: z.array(z.string()),
    cc: z.array(z.string()),
    bcc: z.array(z.string()),
    from: z.string(),
    fromName: z.string().nullable(),
    replyTo: z.string().nullable(),
    subject: z.string(),
    state: z.enum(MessageState),
    tags: z.array(z.string()),
    metadata: z.record(z.string(), z.unknown()).nullable(),
    templateVersionId: z.string().nullable(),
    sesMessageId: z.string().nullable(),
    error: z.string().nullable(),
    queuedAt: timestamp,
    sentAt: timestamp.nullable(),
    deliveredAt: timestamp.nullable(),
    failedAt: timestamp.nullable(),
    createdAt: timestamp,
    campaignId: z.string().nullable(),
    contactId: z.string().nullable(),
    scheduledFor: timestamp.nullable(),
  } satisfies Shape<typeof MESSAGE_SUMMARY>),
)

const Message = named(
  'Message',
  MessageSummary.extend({ events: z.array(z.object({ type: z.enum(MessageEventType), occurredAt: timestamp, payload: z.unknown() })) }),
)

const SendResult = named('SendResult', z.object({ id, state: z.enum(MessageState) }))

const TemplateSummary = named(
  'TemplateSummary',
  z.object({
    id,
    slug: z.string(),
    name: z.string(),
    updatedAt: timestamp,
    currentVersion: z.object({ version: z.int(), subject: z.string(), html: z.string() }),
  } satisfies Shape<Awaited<ReturnType<typeof listTemplates>>[number]>),
)

const Template = named(
  'Template',
  z.object({
    id,
    slug: z.string(),
    name: z.string(),
    version: z.int(),
    subject: z.string(),
    html: z.string(),
    text: z.string().nullable(),
    sampleData: z.record(z.string(), z.unknown()).nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  } satisfies View<typeof templateView>),
)

const RenderedTemplate = named('RenderedTemplate', z.object({ subject: z.string(), html: z.string(), text: z.string(), warnings: z.array(z.string()) } satisfies Shape<RenderResult>))

const Suppression = named(
  'Suppression',
  z.object({ id, organizationId: z.string(), email: z.string(), reason: z.enum(SuppressionReason), sourceMessageId: z.string().nullable(), createdAt: timestamp }),
)

const SuppressionCreated = named('SuppressionCreated', Suppression.pick({ email: true, reason: true }))

const Identity = named(
  'Identity',
  z.object({
    id,
    type: z.enum(IdentityType),
    value: z.string(),
    status: z.enum(IdentityStatus),
    dkimStatus: z.string().nullable(),
    mailFromDomain: z.string().nullable(),
    isDefault: z.boolean(),
    createdAt: timestamp,
  }),
)

const Contact = named(
  'Contact',
  z.object({
    id,
    email: z.string(),
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    tags: z.array(z.string()),
    status: z.enum(ContactStatus),
    source: z.enum(ContactSource),
    createdAt: timestamp,
    updatedAt: timestamp,
    lists: z
      .array(z.object({ slug: z.string(), name: z.string(), status: z.enum(MembershipStatus), subscribedAt: timestamp, unsubscribedAt: timestamp.nullable() }))
      .optional()
      .describe('Present when the contact is returned on its own, absent in a list.'),
  } satisfies View<typeof contactView>),
)

const Event = named(
  'Event',
  z.object({
    id,
    contactId: z.string(),
    email: z.string().optional().describe('Present when listing events.'),
    name: z.string(),
    properties: z.record(z.string(), z.unknown()),
    occurredAt: timestamp,
    createdAt: timestamp,
  } satisfies View<typeof eventView>),
)

const AutomationRun = named(
  'AutomationRun',
  z.object({
    id,
    automationId: z.string(),
    automationName: z.string(),
    contactId: z.string(),
    email: z.string(),
    state: z.enum(RunState),
    stepIndex: z.int(),
    path: z.array(z.int()),
    stepCount: z.int(),
    nextAt: timestamp.nullable(),
    startedAt: timestamp,
    finishedAt: timestamp.nullable(),
    stopReason: z.string().nullable(),
    error: z.string().nullable(),
  } satisfies View<typeof runView>),
)

const ContactDetail = named('ContactDetail', Contact.extend({ events: z.array(Event).describe('The 20 most recent.'), runs: z.array(AutomationRun).describe('The 20 most recent.') }))

const List = named(
  'List',
  z.object({
    id,
    name: z.string(),
    slug: z.string(),
    description: z.string().nullable(),
    doubleOptIn: z.boolean().describe('Form signups must confirm by email before they join.'),
    subscribed: z.int(),
    unsubscribed: z.int(),
    pending: z.int().describe('Form signups waiting for confirmation.'),
    createdAt: timestamp,
    updatedAt: timestamp,
  } satisfies View<typeof listView>),
)

const Segment = named(
  'Segment',
  z.object({
    id,
    name: z.string(),
    slug: z.string(),
    filter: FilterSchema,
    tracked: z.boolean(),
    memberCount: z.int().nullable().describe('Null for an untracked segment.'),
    lastSweptAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  } satisfies View<typeof segmentView>),
)

const SegmentContact = named(
  'SegmentContact',
  z.object({ id, email: z.string(), firstName: z.string().nullable(), lastName: z.string().nullable(), status: z.enum(ContactStatus) } satisfies Shape<SegmentContact>),
)

const SegmentMember = named('SegmentMember', SegmentContact.extend({ enteredAt: timestamp } satisfies Partial<Shape<SegmentMember>>))

const SegmentSnapshot = named('SegmentSnapshot', z.object({ at: timestamp, size: z.int(), entered: z.int(), exited: z.int() } satisfies View<typeof segmentSnapshotView>))

const count = z.int()
const CampaignStats = z.object({
  sent: count,
  delivered: count,
  opened: count,
  clicked: count,
  bounced: count,
  complained: count,
  failed: count,
  queued: count,
  unsubscribed: count,
})
const rate = z.number().describe('A fraction of sent, between 0 and 1.')

const Campaign = named(
  'Campaign',
  z.object({
    id,
    name: z.string(),
    subject: z.string(),
    from: z.string(),
    fromName: z.string().nullable(),
    replyTo: z.string().nullable(),
    listId: z.string(),
    segmentId: z.string().nullable(),
    tagFilter: z.string().nullable(),
    templateId: z.string().nullable(),
    state: z.enum(CampaignState),
    pausedReason: z.string().nullable().describe('Why a paused campaign stopped: a bounce or complaint limit, or who paused it.'),
    abTest: z
      .object({
        subjects: z.array(z.string()).describe('Variant 0 is the campaign subject.'),
        percent: z.int().describe('Share of the audience in the test.'),
        metric: z.enum(['opens', 'clicks']),
        hours: z.int(),
        endsAt: timestamp.nullable(),
        winner: z.int().nullable().describe('Index into subjects once the test is decided.'),
      })
      .nullable(),
    engagedFirst: z.boolean().describe('Sent only to contacts who engaged in the last 90 days until released to the rest.'),
    restReleasedAt: timestamp.nullable().describe('When the rest of the audience was released, for an engaged-first campaign.'),
    recipientCount: z.int(),
    skippedCount: z.int(),
    scheduledAt: timestamp.nullable(),
    startedAt: timestamp.nullable(),
    completedAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    stats: CampaignStats.extend({
      rates: z.object({ delivered: rate, opened: rate, clicked: rate, bounced: rate, complained: rate, unsubscribed: rate }),
    }),
  } satisfies View<typeof campaignView>),
)

const Automation = named(
  'Automation',
  z.object({
    id,
    name: z.string(),
    state: z.enum(AutomationState),
    trigger: TriggerSchema,
    reentry: z.enum(Reentry),
    stepCount: z.int(),
    steps: z.array(AutomationStep).optional().describe('Present when the automation is returned on its own.'),
    activatedAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    runs: z.object({ running: count, completed: count, stopped: count, failed: count }),
  } satisfies View<typeof automationView>),
)

const WebhookEndpoint = named(
  'WebhookEndpoint',
  z.object({
    id,
    url: z.string(),
    description: z.string().nullable(),
    events: z.array(z.string()),
    state: z.enum(WebhookEndpointState),
    failureCount: z.int(),
    lastError: z.string().nullable(),
    disabledAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  } satisfies View<typeof webhookEndpointView>),
)

const WebhookDelivery = named(
  'WebhookDelivery',
  z.object({
    id,
    endpointId: z.string(),
    eventType: z.string(),
    state: z.enum(WebhookDeliveryState),
    attempts: z.int(),
    responseStatus: z.int().nullable(),
    error: z.string().nullable(),
    deliveredAt: timestamp.nullable(),
    createdAt: timestamp,
  } satisfies View<typeof webhookDeliveryView>),
)

named('SendInput', SendInputSchema)
named('ContactInput', ContactInputSchema)
named('EventInput', EventInputSchema)
named('SegmentInput', SegmentInputSchema)
named('TemplateInput', TemplateBodySchema)
named('TemplateCreateInput', TemplateCreateSchema)
named('TemplateRenderInput', TemplateRenderSchema)
named('ContactUnsubscribeInput', ContactUnsubscribeSchema)
named('ListCreateInput', ListCreateSchema)
named('ListSubscribeInput', ListSubscribeSchema)
named('SuppressionCreateInput', SuppressionCreateSchema)

// The batch handlers validate each item on its own so one bad item cannot fail the rest; the
// document describes what a valid item looks like.
const EmailBatchInput = named('EmailBatchInput', z.object({ messages: z.array(SendInputSchema).min(1).max(100) }))
const EventBatchInput = named('EventBatchInput', z.object({ events: z.array(EventInputSchema).min(1).max(100) }))
const itemError = ErrorSchema.shape.error
const EmailBatchResult = named('EmailBatchResult', z.object({ results: z.array(z.union([SendResult, z.object({ error: itemError })])) }))
const EventBatchResult = named('EventBatchResult', z.object({ results: z.array(z.union([Event, z.object({ error: itemError })])) }))

function nameOf(schema: z.ZodType): string {
  const name = registry.get(schema)?.id
  if (!name) throw new Error('Every schema in the document must be named')
  return name
}

function page<T extends z.ZodType>(item: T) {
  return named(`${nameOf(item)}Page`, z.object({ data: z.array(item), nextCursor: z.string().nullable() }))
}

function all<T extends z.ZodType>(item: T) {
  return named(`${nameOf(item)}Collection`, z.object({ data: z.array(item) }))
}

const limit = z.int().min(1).max(100).optional().describe('Page size, 50 by default.')
const cursor = z.string().optional().describe('The nextCursor of the previous page.')
const paged = { limit, cursor }
const since = z.iso.datetime({ offset: true }).optional().describe('Only items created at or after this time.')
const until = z.iso.datetime({ offset: true }).optional().describe('Only items created at or before this time.')

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export type Operation = {
  id: string
  method: HttpMethod
  path: string
  scope: ApiScope
  summary: string
  description?: string
  query?: z.ZodObject
  body?: z.ZodObject
  // A second status is the idempotent outcome: an existing contact, an earlier message or event.
  success: { status: number | [number, number]; description: string; schema?: z.ZodType }
  errors?: Partial<Record<400 | 404 | 409 | 422, string>>
}

const notFound = { 404: '`not_found`' }

export const OPERATIONS: Operation[] = [
  {
    id: 'send_email',
    method: 'POST',
    path: '/emails',
    scope: 'send',
    summary: 'Send one email',
    description: 'Takes either template + data or subject + html. Returns 200 instead of 202 when idempotencyKey matches an earlier message.',
    body: SendInputSchema,
    success: { status: [202, 200], description: 'Queued for delivery.', schema: SendResult },
    errors: { 400: '`validation_error`', 404: '`template_not_found`', 422: '`recipient_suppressed`, `no_sending_identity`, `invalid_from`, `template_render_error`' },
  },
  {
    id: 'send_email_batch',
    method: 'POST',
    path: '/emails/batch',
    scope: 'send',
    summary: 'Send up to 100 emails',
    description: 'One result per input, in order: either the queued message or the error that message alone ran into.',
    body: EmailBatchInput,
    success: { status: 200, description: 'One result per message.', schema: EmailBatchResult },
    errors: { 400: '`validation_error`' },
  },
  {
    id: 'list_messages',
    method: 'GET',
    path: '/emails',
    scope: 'read',
    summary: 'List sent messages, newest first',
    query: z.object({
      ...paged,
      state: z.enum(MessageState).optional(),
      to: z.string().optional().describe('A recipient address.'),
      tag: z.string().optional(),
      from: z.string().optional().describe('The sender address.'),
      campaign: z.string().optional().describe('A campaign id.'),
      since,
      until,
    }),
    success: { status: 200, description: 'A page of messages.', schema: page(MessageSummary) },
    errors: { 400: '`validation_error` for an unparseable date' },
  },
  {
    id: 'get_message',
    method: 'GET',
    path: '/emails/{id}',
    scope: 'read',
    summary: 'Get a message with its delivery events',
    success: { status: 200, description: 'The message.', schema: Message },
    errors: notFound,
  },
  {
    id: 'list_templates',
    method: 'GET',
    path: '/templates',
    scope: 'read',
    summary: 'List templates',
    success: { status: 200, description: 'Every template, most recently updated first.', schema: all(TemplateSummary) },
  },
  {
    id: 'create_template',
    method: 'POST',
    path: '/templates',
    scope: 'write',
    summary: 'Create a template',
    body: TemplateCreateSchema,
    success: { status: 201, description: 'The template at version 1.', schema: Template },
    errors: { 400: '`validation_error`', 409: '`slug_taken`' },
  },
  {
    id: 'get_template',
    method: 'GET',
    path: '/templates/{slug}',
    scope: 'read',
    summary: 'Get a template at its current version',
    success: { status: 200, description: 'The template.', schema: Template },
    errors: notFound,
  },
  {
    id: 'update_template',
    method: 'PUT',
    path: '/templates/{slug}',
    scope: 'write',
    summary: 'Update a template',
    description: 'Always creates a new version rather than editing the current one in place.',
    body: TemplateBodySchema,
    success: { status: 200, description: 'The template at its new version.', schema: Template },
    errors: { 400: '`validation_error`', ...notFound, 409: '`version_conflict` when updated concurrently; retry' },
  },
  {
    id: 'delete_template',
    method: 'DELETE',
    path: '/templates/{slug}',
    scope: 'write',
    summary: 'Delete a template with every version',
    success: { status: 204, description: 'Deleted.' },
    errors: notFound,
  },
  {
    id: 'render_template',
    method: 'POST',
    path: '/templates/{slug}/render',
    scope: 'read',
    summary: 'Render a template with data without sending it',
    description: 'Warnings list variables the data did not resolve.',
    body: TemplateRenderSchema,
    success: { status: 200, description: 'The rendered subject, html and text.', schema: RenderedTemplate },
    errors: { 400: '`validation_error`', ...notFound, 422: '`template_render_error`' },
  },
  {
    id: 'list_suppressions',
    method: 'GET',
    path: '/suppressions',
    scope: 'read',
    summary: 'List suppressed addresses',
    query: z.object({ ...paged, search: z.string().optional().describe('A substring of the address.') }),
    success: { status: 200, description: 'A page of suppressions.', schema: page(Suppression) },
  },
  {
    id: 'add_suppression',
    method: 'POST',
    path: '/suppressions',
    scope: 'write',
    summary: 'Suppress an address so nothing is sent to it',
    body: SuppressionCreateSchema,
    success: { status: 201, description: 'Suppressed.', schema: SuppressionCreated },
    errors: { 400: '`validation_error`' },
  },
  {
    id: 'remove_suppression',
    method: 'DELETE',
    path: '/suppressions/{email}',
    scope: 'write',
    summary: 'Remove a suppression',
    success: { status: 204, description: 'Removed.' },
    errors: notFound,
  },
  {
    id: 'list_identities',
    method: 'GET',
    path: '/identities',
    scope: 'read',
    summary: 'List sending domains and addresses with their verification status',
    success: { status: 200, description: 'Every identity.', schema: all(Identity) },
  },
  {
    id: 'upsert_contact',
    method: 'POST',
    path: '/contacts',
    scope: 'write',
    summary: 'Create or update a contact by email',
    description:
      'Merges attributes, unions tags, and subscribes the contact to the given lists unless it unsubscribed from one before. Returns 201 when the contact was created, 200 when it already existed.',
    body: ContactInputSchema,
    success: { status: [201, 200], description: 'The contact.', schema: Contact },
    errors: { 400: '`validation_error`', 422: '`list_not_found`' },
  },
  {
    id: 'list_contacts',
    method: 'GET',
    path: '/contacts',
    scope: 'read',
    summary: 'List contacts, newest first',
    query: z.object({
      ...paged,
      email: z.string().optional(),
      tag: z.string().optional(),
      list: z.string().optional().describe('A list slug.'),
      status: z.enum(ContactStatus).optional(),
    }),
    success: { status: 200, description: 'A page of contacts.', schema: page(Contact) },
  },
  {
    id: 'get_contact',
    method: 'GET',
    path: '/contacts/{id}',
    scope: 'read',
    summary: 'Get a contact with its lists, recent events and automation runs',
    success: { status: 200, description: 'The contact.', schema: ContactDetail },
    errors: notFound,
  },
  {
    id: 'delete_contact',
    method: 'DELETE',
    path: '/contacts/{id}',
    scope: 'write',
    summary: 'Delete a contact with its events and runs',
    success: { status: 204, description: 'Deleted.' },
    errors: notFound,
  },
  {
    id: 'unsubscribe_contact',
    method: 'POST',
    path: '/contacts/{id}/unsubscribe',
    scope: 'write',
    summary: 'Unsubscribe a contact from one list, or from everything when no list is given',
    body: ContactUnsubscribeSchema,
    success: { status: 200, description: 'The contact.', schema: Contact },
    errors: { 400: '`validation_error`', ...notFound, 422: '`list_not_found`' },
  },
  {
    id: 'list_lists',
    method: 'GET',
    path: '/lists',
    scope: 'read',
    summary: 'List lists with subscriber counts',
    success: { status: 200, description: 'Every list.', schema: all(List) },
  },
  {
    id: 'create_list',
    method: 'POST',
    path: '/lists',
    scope: 'write',
    summary: 'Create a list',
    body: ListCreateSchema,
    success: { status: 201, description: 'The list.', schema: List },
    errors: { 400: '`validation_error`', 409: '`slug_taken`' },
  },
  {
    id: 'subscribe_to_list',
    method: 'POST',
    path: '/lists/{slug}/contacts',
    scope: 'write',
    summary: 'Subscribe an email to a list, creating the contact when missing',
    description: 'Returns 201 when newly subscribed, 200 when already subscribed. An address that unsubscribed from the list cannot be re-added.',
    body: ListSubscribeSchema,
    success: { status: [201, 200], description: 'The contact.', schema: Contact },
    errors: { 400: '`validation_error`', ...notFound, 409: '`previously_unsubscribed`' },
  },
  {
    id: 'unsubscribe_from_list',
    method: 'DELETE',
    path: '/lists/{slug}/contacts/{contactId}',
    scope: 'write',
    summary: 'Unsubscribe a contact from a list',
    success: { status: 204, description: 'Unsubscribed.' },
    errors: notFound,
  },
  {
    id: 'list_segments',
    method: 'GET',
    path: '/segments',
    scope: 'read',
    summary: 'List segments',
    query: z.object(paged),
    success: { status: 200, description: 'A page of segments.', schema: page(Segment) },
  },
  {
    id: 'create_segment',
    method: 'POST',
    path: '/segments',
    scope: 'write',
    summary: 'Create a segment',
    description: 'The slug is derived from the name unless one is given.',
    body: SegmentInputSchema,
    success: { status: 201, description: 'The segment.', schema: Segment },
    errors: { 400: '`validation_error`, including an invalid filter', 409: '`slug_taken`' },
  },
  {
    id: 'get_segment',
    method: 'GET',
    path: '/segments/{id}',
    scope: 'read',
    summary: 'Get a segment with its filter',
    success: { status: 200, description: 'The segment.', schema: Segment },
    errors: notFound,
  },
  {
    id: 'update_segment',
    method: 'PUT',
    path: '/segments/{id}',
    scope: 'write',
    summary: "Replace a segment's name and filter",
    body: SegmentInputSchema,
    success: { status: 200, description: 'The segment.', schema: Segment },
    errors: { 400: '`validation_error`', ...notFound, 409: '`slug_taken`' },
  },
  {
    id: 'delete_segment',
    method: 'DELETE',
    path: '/segments/{id}',
    scope: 'write',
    summary: 'Delete a segment',
    success: { status: 204, description: 'Deleted.' },
    errors: { ...notFound, 409: '`segment_in_use` by an unsent campaign, `segment_is_trigger` of an automation' },
  },
  {
    id: 'list_segment_contacts',
    method: 'GET',
    path: '/segments/{id}/contacts',
    scope: 'read',
    summary: "Evaluate a segment's filter now and list the matching contacts",
    query: z.object(paged),
    success: { status: 200, description: 'A page of contacts.', schema: page(SegmentContact) },
    errors: notFound,
  },
  {
    id: 'list_segment_members',
    method: 'GET',
    path: '/segments/{id}/members',
    scope: 'read',
    summary: "List a tracked segment's stored membership",
    description: 'Always empty for an untracked segment.',
    query: z.object(paged),
    success: { status: 200, description: 'A page of members.', schema: page(SegmentMember) },
    errors: notFound,
  },
  {
    id: 'get_segment_history',
    method: 'GET',
    path: '/segments/{id}/history',
    scope: 'read',
    summary: "List a tracked segment's size snapshots, newest first",
    query: z.object({ limit }),
    success: { status: 200, description: 'The snapshots.', schema: all(SegmentSnapshot) },
    errors: notFound,
  },
  {
    id: 'list_campaigns',
    method: 'GET',
    path: '/campaigns',
    scope: 'read',
    summary: 'List campaigns with delivery and engagement stats',
    query: z.object(paged),
    success: { status: 200, description: 'A page of campaigns.', schema: page(Campaign) },
  },
  {
    id: 'get_campaign',
    method: 'GET',
    path: '/campaigns/{id}',
    scope: 'read',
    summary: 'Get a campaign with its stats',
    success: { status: 200, description: 'The campaign.', schema: Campaign },
    errors: notFound,
  },
  {
    id: 'record_event',
    method: 'POST',
    path: '/events',
    scope: 'write',
    summary: 'Record an event for a contact, creating the contact when missing',
    description: 'Events can trigger automations. Returns 201 when recorded, 200 when idempotencyKey matches an earlier event.',
    body: EventInputSchema,
    success: { status: [201, 200], description: 'The event.', schema: Event },
    errors: { 400: '`validation_error`' },
  },
  {
    id: 'record_event_batch',
    method: 'POST',
    path: '/events/batch',
    scope: 'write',
    summary: 'Record up to 100 events',
    description: 'One result per input, in order: either the event or the error that event alone ran into.',
    body: EventBatchInput,
    success: { status: 200, description: 'One result per event.', schema: EventBatchResult },
    errors: { 400: '`validation_error`' },
  },
  {
    id: 'list_events',
    method: 'GET',
    path: '/events',
    scope: 'read',
    summary: 'List events, newest first',
    query: z.object({ ...paged, email: z.string().optional(), name: z.string().optional(), since, until }),
    success: { status: 200, description: 'A page of events.', schema: page(Event) },
    errors: { 400: '`validation_error` for an unparseable date' },
  },
  {
    id: 'list_automations',
    method: 'GET',
    path: '/automations',
    scope: 'read',
    summary: 'List automations with run counts',
    query: z.object(paged),
    success: { status: 200, description: 'A page of automations.', schema: page(Automation) },
  },
  {
    id: 'get_automation',
    method: 'GET',
    path: '/automations/{id}',
    scope: 'read',
    summary: 'Get an automation with its steps',
    success: { status: 200, description: 'The automation.', schema: Automation },
    errors: notFound,
  },
  {
    id: 'list_automation_runs',
    method: 'GET',
    path: '/automations/{id}/runs',
    scope: 'read',
    summary: "List an automation's runs",
    query: z.object({ ...paged, state: z.enum(RunState).optional() }),
    success: { status: 200, description: 'A page of runs.', schema: page(AutomationRun) },
    errors: notFound,
  },
  {
    id: 'list_webhooks',
    method: 'GET',
    path: '/webhooks',
    scope: 'read',
    summary: 'List webhook endpoints',
    query: z.object(paged),
    success: { status: 200, description: 'A page of endpoints.', schema: page(WebhookEndpoint) },
  },
  {
    id: 'get_webhook',
    method: 'GET',
    path: '/webhooks/{id}',
    scope: 'read',
    summary: 'Get a webhook endpoint',
    success: { status: 200, description: 'The endpoint.', schema: WebhookEndpoint },
    errors: notFound,
  },
  {
    id: 'list_webhook_deliveries',
    method: 'GET',
    path: '/webhooks/{id}/deliveries',
    scope: 'read',
    summary: "List a webhook endpoint's deliveries",
    query: z.object({ ...paged, state: z.enum(WebhookDeliveryState).optional() }),
    success: { status: 200, description: 'A page of deliveries.', schema: page(WebhookDelivery) },
    errors: notFound,
  },
]

export function pathParams(path: string): string[] {
  return [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
}

// Request schemas are rendered as input (a field with a default is optional) and Date fields, which
// only exist after coercion, as the ISO 8601 string that is actually sent or received.
export const JSON_SCHEMA_OPTIONS = {
  target: 'draft-2020-12',
  io: 'input',
  unrepresentable: 'any',
  override: (ctx) => {
    const schema = ctx.jsonSchema
    if (ctx.zodSchema._zod.def.type === 'date') Object.assign(schema, { type: 'string', format: 'date-time' })
    if (schema.minimum === Number.MIN_SAFE_INTEGER) delete schema.minimum
    if (schema.maximum === Number.MAX_SAFE_INTEGER) delete schema.maximum
  },
} satisfies z.core.ToJSONSchemaParams

export type JsonSchema = Record<string, unknown>

export function stripMeta(schema: JsonSchema): JsonSchema {
  const rest = { ...schema }
  delete rest.$schema
  delete rest.$id
  return rest
}

function componentSchemas(): Record<string, JsonSchema> {
  const { schemas } = z.toJSONSchema(registry, { ...JSON_SCHEMA_OPTIONS, uri: (name) => `#/components/schemas/${name}` })
  return Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [name, stripMeta(schema)]))
}

function schemaRef(schema: z.ZodType): JsonSchema {
  return { $ref: `#/components/schemas/${nameOf(schema)}` }
}

function parameters(op: Operation) {
  const path = pathParams(op.path).map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } }))
  const query = Object.entries(op.query?.shape ?? {}).map(([name, field]) => {
    const { description, ...schema } = stripMeta(z.toJSONSchema(field as z.ZodType, JSON_SCHEMA_OPTIONS))
    return { name, in: 'query', required: !(field as z.ZodType).safeParse(undefined).success, ...(description ? { description } : {}), schema }
  })
  return [...path, ...query]
}

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'The request is malformed',
  401: 'Missing or invalid API key (`unauthorized`).',
  403: 'The API key lacks the required scope (`forbidden`).',
  404: 'Not found',
  409: 'Conflict',
  422: 'Well-formed but cannot be carried out',
  429: 'Rate limited (`rate_limited`); the retry-after header gives the seconds to wait.',
  500: 'Internal error (`internal_error`).',
}

function responses(op: Operation) {
  const success = {
    description: op.success.description,
    ...(op.success.schema ? { content: { 'application/json': { schema: schemaRef(op.success.schema) } } } : {}),
  }
  const errors = Object.fromEntries(
    Object.entries(op.errors ?? {}).map(([status, codes]) => [
      status,
      { description: `${ERROR_DESCRIPTIONS[Number(status)]}: ${codes}.`, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    ]),
  )
  const common = Object.fromEntries([401, 403, 429, 500].map((status) => [status, { $ref: `#/components/responses/${status}` }]))
  const statuses = typeof op.success.status === 'number' ? [op.success.status] : op.success.status
  return { ...Object.fromEntries(statuses.map((status) => [status, success])), ...errors, ...common }
}

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const op of OPERATIONS) {
    paths[op.path] ??= {}
    paths[op.path][op.method.toLowerCase()] = {
      operationId: op.id,
      summary: op.summary,
      ...(op.description ? { description: op.description } : {}),
      tags: [op.path.split('/')[1]],
      'x-scope': op.scope,
      parameters: parameters(op),
      ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: schemaRef(op.body) } } } } : {}),
      responses: responses(op),
    }
  }
  return {
    openapi: '3.1.0',
    jsonSchemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    info: {
      title: 'Ravn API',
      version: '1',
      description: 'Every endpoint authenticates with an API key as a bearer token. Each operation names the scope it needs in x-scope.',
    },
    servers: [{ url: '/api/v1' }],
    security: [{ apiKey: [] }],
    paths,
    components: {
      securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: 'An API key, ravn_live_...' } },
      schemas: componentSchemas(),
      responses: Object.fromEntries(
        [401, 403, 429, 500].map((status) => [status, { description: ERROR_DESCRIPTIONS[status], content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }]),
      ),
    },
  }
}
