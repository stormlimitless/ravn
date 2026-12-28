import type { AudienceContact } from '@/lib/contacts/audience'
import { domainOf } from '@/lib/email/addresses'
import { publicUrl, signToken } from '@/lib/crypto/signed-token'
import { contactVars } from './sample'
import { signUnsubscribeToken, unsubscribeUrl } from './unsubscribe'

import { FOOTER_TEXT } from './footer'
const FOOTER_HTML = `<p style="font-size:12px;color:#666">${FOOTER_TEXT} <a href="{{unsubscribeUrl}}">Unsubscribe</a>.</p>`

export function campaignContext(contact: AudienceContact, campaign: { id: string; name: string; subject: string; listId: string }) {
  const token = signUnsubscribeToken({ contactId: contact.id, listId: campaign.listId, campaignId: campaign.id })
  return {
    token,
    data: { contact: contactVars(contact), unsubscribeUrl: unsubscribeUrl(token), webVersionUrl: webVersionUrl(campaign.id, contact.id), campaign: { name: campaign.name, subject: campaign.subject } },
  }
}

/** The recipient's own copy in a browser, for "View in browser" links. */
export function webVersionUrl(campaignId: string, contactId: string): string {
  return publicUrl(`/w/${signToken('web-version', [campaignId, contactId])}`)
}

export function ensureUnsubscribeLink(source: { subject: string; html: string; text: string | null }) {
  let html = source.html
  if (!html.includes('unsubscribeUrl')) {
    const close = html.search(/<\/body>/i)
    html = close === -1 ? `${html}${FOOTER_HTML}` : `${html.slice(0, close)}${FOOTER_HTML}${html.slice(close)}`
  }
  const text = source.text !== null && !source.text.includes('unsubscribeUrl') ? `${source.text}\n\nUnsubscribe: {{unsubscribeUrl}}` : source.text
  return { subject: source.subject, html, text }
}

export function listUnsubscribeHeaders(token: string, from: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl(token)}>, <mailto:unsubscribe@${domainOf(from)}?subject=${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}
