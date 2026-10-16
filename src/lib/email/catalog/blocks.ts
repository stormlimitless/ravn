import type { CatalogTheme } from './theme'

/**
 * The email-safe building blocks every catalog template is assembled from: nested tables, inline
 * CSS, explicit widths, `border="0" cellpadding="0" cellspacing="0"` everywhere, no flexbox or
 * grid, and no background-image carrying content. The single `<style>` block only holds mobile
 * media queries — the layout stands up without it, which is what Outlook sees.
 */

export const CONTAINER = 600
const GUTTER = 32
const CONTENT = CONTAINER - GUTTER * 2

/** A self-contained grey placeholder, so previews render with no network and no stock photo. */
export function placeholderImage(label: string, width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#ded9d1"/><text x="50%" y="50%" fill="#8a8178" font-family="Helvetica,Arial,sans-serif" font-size="16" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function table(inner: string, attrs = `width="100%"`): string {
  return `<table role="presentation" ${attrs} border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${inner}</table>`
}

type Align = 'left' | 'center' | 'right'
type RowOptions = { padding?: string; bg?: string; align?: Align; className?: string }
type TextOptions = { size?: number; color?: string; align?: Align; margin?: string }

/** One `<tr>` of the 600px container table. Every block below returns exactly this. */
export function row(inner: string, { padding = `0 ${GUTTER}px`, bg, align = 'left', className }: RowOptions = {}): string {
  const background = bg ? ` bgcolor="${bg}"` : ''
  const cls = className ? ` class="${className}"` : ''
  return `<tr${cls}><td align="${align}"${background} style="padding:${padding};${bg ? `background-color:${bg};` : ''}">${inner}</td></tr>`
}

export function spacer(height: number, bg?: string): string {
  return `<tr><td${bg ? ` bgcolor="${bg}"` : ''} height="${height}" style="height:${height}px;line-height:${height}px;font-size:0;${bg ? `background-color:${bg};` : ''}">&nbsp;</td></tr>`
}

export function divider(t: CatalogTheme, padding = `24px ${GUTTER}px`, { thickness = 1, style = 'solid' }: { thickness?: number; style?: 'solid' | 'dashed' | 'dotted' } = {}): string {
  // A filled cell is the most robust solid rule; dashes and dots have to come from a border.
  const cell =
    style === 'solid'
      ? `<td height="${thickness}" style="height:${thickness}px;line-height:${thickness}px;font-size:0;background-color:${t.border};">&nbsp;</td>`
      : `<td height="${thickness}" style="height:${thickness}px;line-height:0;font-size:0;border-top:${thickness}px ${style} ${t.border};">&nbsp;</td>`
  return row(`<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>${cell}</tr></table>`, { padding })
}

export function eyebrow(t: CatalogTheme, text: string, color = t.accent): string {
  return `<p style="margin:0 0 10px;font-family:${t.bodyFont};font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${color};">${text}</p>`
}

export function heading(t: CatalogTheme, text: string, { size = 28, color = t.heading, align = 'left', margin = '0 0 14px' }: TextOptions = {}): string {
  return `<h1 style="margin:${margin};font-family:${t.headingFont};font-size:${size}px;line-height:${Math.round(size * 1.25)}px;font-weight:bold;color:${color};text-align:${align};">${text}</h1>`
}

export function subheading(t: CatalogTheme, text: string, { size = 19, color = t.heading, align = 'left' }: TextOptions = {}): string {
  return `<h2 style="margin:0 0 10px;font-family:${t.headingFont};font-size:${size}px;line-height:${Math.round(size * 1.3)}px;font-weight:bold;color:${color};text-align:${align};">${text}</h2>`
}

export function paragraph(t: CatalogTheme, html: string, { size = 16, color = t.text, align = 'left', margin = '0 0 16px' }: TextOptions = {}): string {
  return `<p style="margin:${margin};font-family:${t.bodyFont};font-size:${size}px;line-height:${Math.round(size * 1.6)}px;color:${color};text-align:${align};">${html}</p>`
}

export function small(t: CatalogTheme, html: string, { align = 'left', color = t.muted }: TextOptions = {}): string {
  return paragraph(t, html, { size: 13, color, align, margin: '0 0 10px' })
}

export function link(t: CatalogTheme, label: string, href: string): string {
  return `<a href="${href}" style="color:${t.accent};text-decoration:underline;">${label}</a>`
}

/** Bulletproof button: a one-cell table with bgcolor, so Outlook paints it without the radius. */
export function button(
  t: CatalogTheme,
  label: string,
  href: string,
  { align = 'left', full = false, fontSize = 15, paddingY = 14, paddingX = 30 }: { align?: Align; full?: boolean; fontSize?: number; paddingY?: number; paddingX?: number } = {},
): string {
  const inner = `<tr><td align="center" bgcolor="${t.accent}" style="border-radius:${t.radius}px;background-color:${t.accent};"><a href="${href}" style="display:inline-block;padding:${paddingY}px ${paddingX}px;font-family:${t.bodyFont};font-size:${fontSize}px;line-height:${Math.round(fontSize * 1.2)}px;font-weight:bold;color:${t.accentText};text-decoration:none;border-radius:${t.radius}px;">${label}</a></td></tr>`
  return `<table role="presentation" ${full ? 'width="100%"' : ''} border="0" cellpadding="0" cellspacing="0" align="${align}" style="border-collapse:separate;${align === 'center' ? 'margin:0 auto;' : ''}">${inner}</table>`
}

export function outlineButton(t: CatalogTheme, label: string, href: string, { align = 'left' }: { align?: Align } = {}): string {
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="${align}" style="border-collapse:separate;${align === 'center' ? 'margin:0 auto;' : ''}"><tr><td align="center" bgcolor="${t.surface}" style="border:2px solid ${t.accent};border-radius:${t.radius}px;"><a href="${href}" style="display:inline-block;padding:12px 26px;font-family:${t.bodyFont};font-size:15px;line-height:18px;font-weight:bold;color:${t.accent};text-decoration:none;">${label}</a></td></tr></table>`
}

export function image(src: string, alt: string, width: number, height: number, { radius = 0 } = {}): string {
  return `<img src="${src}" alt="${alt}" width="${width}" height="${height}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;outline:none;text-decoration:none;${radius ? `border-radius:${radius}px;` : ''}" />`
}

/** Full-bleed image row — explicit width, never a background-image. */
export function imageRow(src: string, alt: string, { width = CONTAINER, height = 320, padding = '0' } = {}): string {
  return row(image(src, alt, width, height), { padding, align: 'center' })
}

/**
 * Two or three equal columns using the ghost-table pattern: Outlook reads the conditional tables,
 * every other client reflows the inline-block divs and stacks them on narrow screens.
 */
export function columns(cells: string[], { padding = `0 ${GUTTER}px`, gap = 24, bg, className }: RowOptions & { gap?: number } = {}): string {
  const width = Math.floor((CONTENT - gap * (cells.length - 1)) / cells.length)
  const open = `<!--[if mso]><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td width="${width}" valign="top"><![endif]-->`
  const between = `<!--[if mso]></td><td width="${gap}">&nbsp;</td><td width="${width}" valign="top"><![endif]-->`
  const close = `<!--[if mso]></td></tr></table><![endif]-->`
  const divs = cells
    .map((cell) => `<div class="col" style="display:inline-block;width:100%;max-width:${width}px;vertical-align:top;">${cell}</div>`)
    .join(`${between}<!--[if !mso]><!--><div class="gap" style="display:inline-block;width:${gap}px;">&nbsp;</div><!--<![endif]-->`)
  return row(`${open}${divs}${close}`, { padding, bg, className, align: 'left' })
}

/**
 * Image beside copy, as a nested table rather than a row — usable inside `{{#each}}` bodies.
 * The `stack` class is the only thing the media query touches here.
 */
export function mediaObject(img: string, body: string, { imageWidth = 180, reverse = false } = {}): string {
  const media = `<td class="stack" width="${imageWidth}" valign="top" style="padding:${reverse ? '0 0 0 20px' : '0 20px 0 0'};">${img}</td>`
  const copy = `<td class="stack" valign="top">${body}</td>`
  return table(`<tr>${reverse ? copy + media : media + copy}</tr>`)
}

/** A tinted panel that spans the content width — stats, quotes, callouts. */
export function panel(t: CatalogTheme, inner: string, { padding = `0 ${GUTTER}px`, bg = t.panel, inset = '24px' } = {}): string {
  return row(table(`<tr><td bgcolor="${bg}" style="padding:${inset};background-color:${bg};border-radius:${t.radius * 2}px;">${inner}</td></tr>`), { padding })
}

export function logoRow(t: CatalogTheme): string {
  return row(`<p style="margin:0;font-family:${t.headingFont};font-size:18px;font-weight:bold;letter-spacing:1px;color:${t.heading};">{{company.name}}</p>`, { padding: `28px ${GUTTER}px 20px`, align: 'center' })
}

/**
 * The footer every stock template ships with. `{{unsubscribeUrl}}` is the same variable the
 * campaign sender injects (see lib/campaigns/content.ts), so a catalog template already satisfies
 * `ensureUnsubscribeLink` and never gets a second footer appended.
 */
export function footer(t: CatalogTheme): string {
  const style = `margin:0 0 8px;font-family:${t.bodyFont};font-size:12px;line-height:19px;color:${t.muted};text-align:center;`
  return [
    divider(t, `8px ${GUTTER}px 20px`),
    row(
      [
        `<p style="${style}">{{company.name}} · {{company.address}}</p>`,
        `<p style="${style}">You are receiving this email because you subscribed to updates from {{company.name}}.</p>`,
        `<p style="${style}"><a href="{{unsubscribeUrl}}" style="color:${t.muted};text-decoration:underline;">Unsubscribe</a> &nbsp;·&nbsp; <a href="{{company.url}}" style="color:${t.muted};text-decoration:underline;">Visit our site</a></p>`,
      ].join(''),
      { padding: `0 ${GUTTER}px 32px`, align: 'center' },
    ),
  ].join('')
}

const MEDIA = `.hide-lg{display:none}@media only screen and (max-width:620px){.hide-sm{display:none!important}.hide-lg{display:table-row!important}.container{width:100%!important}.col{max-width:100%!important;display:block!important}.gap{display:none!important;width:0!important}.stack{display:block!important;width:100%!important}}`

/** Wraps the rows in the document shell: preheader first, then the centred 600px card. */
export function emailDocument({ t, title, preheader, rows, css = '' }: { t: CatalogTheme; title: string; preheader: string; rows: string; css?: string }): string {
  return `<!doctype html>
<html lang="en" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="x-ua-compatible" content="ie=edge" />
<meta name="x-apple-disable-message-reformatting" />
<title>${title}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style type="text/css">${MEDIA}${css}</style>
</head>
<body style="margin:0;padding:0;width:100%;background-color:${t.page};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:${t.page};">${preheader}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${t.page}" style="border-collapse:collapse;background-color:${t.page};">
<tr><td align="center" style="padding:24px 10px;">
<table role="presentation" class="container" width="${CONTAINER}" border="0" cellpadding="0" cellspacing="0" bgcolor="${t.surface}" style="width:${CONTAINER}px;max-width:${CONTAINER}px;border-collapse:collapse;background-color:${t.surface};">
${rows}
</table>
</td></tr>
</table>
</body>
</html>`
}
