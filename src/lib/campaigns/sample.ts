import type { AudienceContact } from '@/lib/contacts/audience'

export const SAMPLE_CONTACT: AudienceContact = { id: 'sample', email: 'sample@example.com', firstName: 'Sample', lastName: 'Contact', attributes: {}, tags: [] }

export function contactVars(contact: AudienceContact): Record<string, unknown> {
  return { ...contact.attributes, email: contact.email, firstName: contact.firstName, lastName: contact.lastName }
}

export function previewContext(campaign: { name: string; subject: string }): Record<string, unknown> {
  return { contact: contactVars(SAMPLE_CONTACT), unsubscribeUrl: '#', webVersionUrl: '#', campaign: { name: campaign.name, subject: campaign.subject } }
}

export function previewRunContext(automation: { name: string }, eventName: string | null): Record<string, unknown> {
  return {
    contact: contactVars(SAMPLE_CONTACT),
    event: eventName ? { name: eventName, properties: {}, occurredAt: '2026-01-01T00:00:00.000Z' } : null,
    automation: { name: automation.name },
    unsubscribeUrl: '#',
  }
}
