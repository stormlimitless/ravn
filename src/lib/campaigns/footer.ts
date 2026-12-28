// No server imports: the design editor uses these to preview the footer ravn adds at send time.

export const FOOTER_TEXT = 'You receive this email because you subscribed.'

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
