import type { AudienceContact } from '@/lib/contacts/audience'
import { domainOf } from '@/lib/email/addresses'
import { contactVars } from './sample'
import { signUnsubscribeToken, unsubscribeUrl } from './unsubscribe'

const FOOTER_HTML = '<p style="font-size:12px;color:#666">You receive this email because you subscribed. <a href="{{unsubscribeUrl}}">Unsubscribe</a>.</p>'

export function campaignContext(contact: AudienceContact, campaign: { id: string; name: string; subject: string; listId: string }) {
  const token = signUnsubscribeToken({ contactId: contact.id, listId: campaign.listId, campaignId: campaign.id })
  return { token, data: { contact: contactVars(contact), unsubscribeUrl: unsubscribeUrl(token), campaign: { name: campaign.name, subject: campaign.subject } } }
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

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function plainText(html: string): string {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').toLowerCase()
}

export function addressLines(address: string): string[] {
  return address.split(/[\n,]/).map((l) => l.trim()).filter(Boolean)
}

/** True when every line of the address already appears in the email, as in a footer someone designed themselves. */
export function containsAddress(html: string, address: string): boolean {
  const text = plainText(html)
  return addressLines(address).every((line) => text.includes(line.replace(/\s+/g, ' ').toLowerCase()))
}

export function ensurePostalAddress(source: { subject: string; html: string; text: string | null }, address: string | null) {
  if (!address?.trim() || containsAddress(source.html, address)) return source
  const lines = addressLines(address)
  const block = `<p style="font-size:12px;color:#666">${lines.map(escapeHtml).join('<br>')}</p>`
  const close = source.html.search(/<\/body>/i)
  const html = close === -1 ? `${source.html}${block}` : `${source.html.slice(0, close)}${block}${source.html.slice(close)}`
  const text = source.text !== null ? `${source.text}\n\n${lines.join(', ')}` : null
  return { subject: source.subject, html, text }
}

export function listUnsubscribeHeaders(token: string, from: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl(token)}>, <mailto:unsubscribe@${domainOf(from)}?subject=${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}
