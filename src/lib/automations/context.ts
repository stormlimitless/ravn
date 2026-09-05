import type { Automation, Contact, Event } from '@prisma/client'
import { contactVars } from '@/lib/campaigns/sample'
import { ensureUnsubscribeLink, listUnsubscribeHeaders } from '@/lib/campaigns/content'
import { signUnsubscribeToken, unsubscribeUrl } from '@/lib/campaigns/unsubscribe'

export type RunContact = Pick<Contact, 'id' | 'email' | 'firstName' | 'lastName' | 'attributes' | 'tags'>
export type RunEvent = Pick<Event, 'name' | 'properties' | 'occurredAt'>
type StepContent = { subject: string; html: string; text: string | null }

export function runContext(contact: RunContact, run: { id: string }, automation: Pick<Automation, 'name' | 'triggerType' | 'triggerListId'>, event: RunEvent | null, from: string) {
  const data: Record<string, unknown> = {
    contact: contactVars({ ...contact, attributes: (contact.attributes ?? {}) as Record<string, unknown> }),
    event: event ? { name: event.name, properties: event.properties, occurredAt: event.occurredAt.toISOString() } : null,
    automation: { name: automation.name },
  }
  if (automation.triggerType !== 'list_subscribed' || !automation.triggerListId) return { data }
  // The token's campaignId slot carries the run id so the unsubscribe page can find the originating message.
  const token = signUnsubscribeToken({ contactId: contact.id, listId: automation.triggerListId, campaignId: run.id })
  data.unsubscribeUrl = unsubscribeUrl(token)
  return { data, headers: listUnsubscribeHeaders(token, from) }
}

export function stepSource(automation: Pick<Automation, 'triggerType'>, content: StepContent): StepContent {
  return automation.triggerType === 'list_subscribed' ? ensureUnsubscribeLink(content) : content
}
