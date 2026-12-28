// The account emails ravn sends on its own behalf (confirm a signup, still interested?). Names go in
// as Handlebars variables rather than spliced into the source, so a list called "Deals {{" can
// neither break the template nor inject markup.

export function noticeEmail(opts: { subject: string; intro: string; button: string; url: string; note: string; footer?: string }) {
  const footer = opts.footer ?? ''
  return {
    subject: opts.subject,
    html: `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;max-width:32rem;margin:0 auto;padding:24px"><p>${opts.intro}</p><p><a href="${opts.url}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${opts.button}</a></p><p style="font-size:12px;color:#666">${opts.note}</p>${footer}</body></html>`,
    text: `${opts.intro.replace(/<[^>]+>/g, '')}\n\n${opts.button}: ${opts.url}\n\n${opts.note}`,
  }
}
