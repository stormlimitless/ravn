import type { HttpMethod } from '@/lib/api/openapi'
import * as automations from '@/app/api/v1/automations/route'
import * as automation from '@/app/api/v1/automations/[id]/route'
import * as automationRuns from '@/app/api/v1/automations/[id]/runs/route'
import * as campaigns from '@/app/api/v1/campaigns/route'
import * as campaign from '@/app/api/v1/campaigns/[id]/route'
import * as contacts from '@/app/api/v1/contacts/route'
import * as contact from '@/app/api/v1/contacts/[id]/route'
import * as contactUnsubscribe from '@/app/api/v1/contacts/[id]/unsubscribe/route'
import * as emails from '@/app/api/v1/emails/route'
import * as email from '@/app/api/v1/emails/[id]/route'
import * as emailBatch from '@/app/api/v1/emails/batch/route'
import * as events from '@/app/api/v1/events/route'
import * as eventBatch from '@/app/api/v1/events/batch/route'
import * as identities from '@/app/api/v1/identities/route'
import * as lists from '@/app/api/v1/lists/route'
import * as listContacts from '@/app/api/v1/lists/[slug]/contacts/route'
import * as listContact from '@/app/api/v1/lists/[slug]/contacts/[contactId]/route'
import * as segments from '@/app/api/v1/segments/route'
import * as segment from '@/app/api/v1/segments/[id]/route'
import * as segmentContacts from '@/app/api/v1/segments/[id]/contacts/route'
import * as segmentHistory from '@/app/api/v1/segments/[id]/history/route'
import * as segmentMembers from '@/app/api/v1/segments/[id]/members/route'
import * as suppressions from '@/app/api/v1/suppressions/route'
import * as suppression from '@/app/api/v1/suppressions/[email]/route'
import * as templates from '@/app/api/v1/templates/route'
import * as template from '@/app/api/v1/templates/[slug]/route'
import * as templateRender from '@/app/api/v1/templates/[slug]/render/route'
import * as webhooks from '@/app/api/v1/webhooks/route'
import * as webhook from '@/app/api/v1/webhooks/[id]/route'
import * as webhookDeliveries from '@/app/api/v1/webhooks/[id]/deliveries/route'

export type RouteHandler = (req: Request, route: { params: Promise<Record<string, string>> }) => Promise<Response>

// The v1 route modules keyed by their OpenAPI path, so a tool call runs the exact handler a REST
// request would, with its authentication, scope check, rate limit, validation and error mapping.
export const ROUTES: Record<string, Partial<Record<HttpMethod, RouteHandler>>> = {
  '/automations': automations,
  '/automations/{id}': automation,
  '/automations/{id}/runs': automationRuns,
  '/campaigns': campaigns,
  '/campaigns/{id}': campaign,
  '/contacts': contacts,
  '/contacts/{id}': contact,
  '/contacts/{id}/unsubscribe': contactUnsubscribe,
  '/emails': emails,
  '/emails/{id}': email,
  '/emails/batch': emailBatch,
  '/events': events,
  '/events/batch': eventBatch,
  '/identities': identities,
  '/lists': lists,
  '/lists/{slug}/contacts': listContacts,
  '/lists/{slug}/contacts/{contactId}': listContact,
  '/segments': segments,
  '/segments/{id}': segment,
  '/segments/{id}/contacts': segmentContacts,
  '/segments/{id}/history': segmentHistory,
  '/segments/{id}/members': segmentMembers,
  '/suppressions': suppressions,
  '/suppressions/{email}': suppression,
  '/templates': templates,
  '/templates/{slug}': template,
  '/templates/{slug}/render': templateRender,
  '/webhooks': webhooks,
  '/webhooks/{id}': webhook,
  '/webhooks/{id}/deliveries': webhookDeliveries,
}
