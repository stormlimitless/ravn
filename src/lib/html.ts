export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** A bare page for the public links in emails (unsubscribe, confirm, stay), which live outside the app's layout. */
export function publicPage(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#111}button{font:inherit;padding:.5rem 1rem;margin-right:.5rem;cursor:pointer}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

/**
 * An organization's email markup served on this app's origin. The CSP sandbox gives it an opaque
 * origin, so it cannot run scripts, read cookies or reach the dashboard; links open in a new tab.
 */
export function sandboxedEmail(html: string, cache = 'no-store'): Response {
  const withBase = /<head(\s[^>]*)?>/i.test(html) ? html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}<base target="_blank">`) : `<base target="_blank">${html}`
  return new Response(withBase, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "sandbox allow-popups allow-popups-to-escape-sandbox; script-src 'none'; object-src 'none'",
      'x-content-type-options': 'nosniff',
      'cache-control': cache,
    },
  })
}
