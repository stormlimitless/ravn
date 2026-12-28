import { Resolver } from 'node:dns/promises'
import type { Campaign } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { domainOf } from '@/lib/email/addresses'
import { resolveFrom, SendError } from '@/lib/email/send'
import { readSetup, stripSetup } from './audience-targeting'
import { CampaignError, resolveCampaignContent } from './campaigns'
import { ensureUnsubscribeLink } from './content'
import { ensurePostalAddress } from './footer'

export type ReviewStatus = 'pass' | 'warn' | 'fail'
export type ReviewItem = { id: string; status: ReviewStatus; title: string; detail: string }

// Gmail hides everything after the first 102 KB of HTML behind "[Message clipped]", including
// the footer with the unsubscribe link and the open-tracking pixel SES puts at the very end.
export const GMAIL_CLIP_BYTES = 102 * 1024
const SUBJECT_CUTOFF = 60

// Domains whose DMARC policy rejects mail sent on their behalf from anywhere else, SES included.
const MAILBOX_PROVIDERS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'web.de', 'yandex.com', 'mail.ru'])

type ReviewInput = { subject: string; previewText: string; html: string; text: string | null; postalAddress: string | null }

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function subjectCheck(subject: string): ReviewItem {
  const letters = subject.replace(/\{\{[^}]*\}\}/g, '').replace(/[^\p{L}]/gu, '')
  const upper = letters.replace(/[^\p{Lu}]/gu, '')
  if (letters.length >= 10 && upper.length / letters.length > 0.6) {
    return { id: 'subject', status: 'warn', title: 'Subject is mostly capitals', detail: 'Spam filters and readers both treat shouting subjects as a red flag.' }
  }
  if ((subject.match(/!/g) ?? []).length > 1) {
    return { id: 'subject', status: 'warn', title: 'Subject has several exclamation marks', detail: 'Spam filters score repeated punctuation. One is plenty.' }
  }
  if (subject.length > SUBJECT_CUTOFF) {
    return { id: 'subject', status: 'warn', title: `Subject is ${subject.length} characters`, detail: `Most inboxes cut a subject off around ${SUBJECT_CUTOFF} characters, phones sooner. Put the important part first.` }
  }
  return { id: 'subject', status: 'pass', title: 'Subject line', detail: subject }
}

function linkChecks(html: string): ReviewItem[] {
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1].trim()).filter((h) => !h.includes('{{'))
  const items: ReviewItem[] = []
  const empty = hrefs.filter((h) => h === '' || h === '#')
  if (empty.length > 0) items.push({ id: 'links-empty', status: 'warn', title: `${plural(empty.length, 'link')} ${empty.length === 1 ? 'goes' : 'go'} nowhere`, detail: 'A link with an empty or "#" target does nothing when it is clicked.' })
  const placeholder = hrefs.filter((h) => /^https?:\/\/(localhost|127\.0\.0\.1|(www\.)?example\.(com|org|net))([:/?#]|$)/i.test(h))
  if (placeholder.length > 0) items.push({ id: 'links-placeholder', status: 'warn', title: `${plural(placeholder.length, 'link')} ${placeholder.length === 1 ? 'points' : 'point'} at a placeholder`, detail: [...new Set(placeholder)].slice(0, 3).join(', ') })
  const insecure = hrefs.filter((h) => /^http:\/\//i.test(h) && !placeholder.includes(h))
  if (insecure.length > 0) items.push({ id: 'links-http', status: 'warn', title: `${plural(insecure.length, 'link')} ${insecure.length === 1 ? 'uses' : 'use'} http://`, detail: 'Browsers warn on unencrypted pages and some filters score them. Use https:// where the site supports it.' })
  return items
}

/** Everything that can be judged from the content alone. */
export function reviewContent(input: ReviewInput): ReviewItem[] {
  const items: ReviewItem[] = [subjectCheck(input.subject)]

  items.push(
    input.previewText.trim()
      ? { id: 'preview', status: 'pass', title: 'Preview text', detail: input.previewText }
      : { id: 'preview', status: 'warn', title: 'No preview text', detail: 'Inboxes fill the line after the subject with the first words of the email instead, often "View in browser" or an image description.' },
  )

  const body = stripSetup(input.html)
  items.push({
    id: 'unsubscribe',
    status: 'pass',
    title: 'One-click unsubscribe',
    detail: body.includes('unsubscribeUrl')
      ? 'Your footer links to the unsubscribe page, and every message carries List-Unsubscribe headers.'
      : 'ravn adds an unsubscribe footer and List-Unsubscribe headers to every message.',
  })

  items.push(
    input.postalAddress?.trim()
      ? { id: 'address', status: 'pass', title: 'Postal address', detail: 'Your postal address is in the footer.' }
      : { id: 'address', status: 'warn', title: 'No postal address', detail: 'Anti-spam laws such as CAN-SPAM require a physical address in commercial email. Add one under Settings and ravn puts it in the footer.' },
  )

  const final = ensurePostalAddress(ensureUnsubscribeLink({ subject: input.subject, html: body, text: input.text }), input.postalAddress)
  const bytes = Buffer.byteLength(final.html, 'utf8')
  const kb = Math.ceil(bytes / 1024)
  items.push(
    bytes > GMAIL_CLIP_BYTES
      ? { id: 'size', status: 'warn', title: `Email is ${kb} KB`, detail: 'Gmail clips anything over 102 KB, hiding the rest of the email and the unsubscribe link behind "View entire message". Trim the content or custom HTML.' }
      : { id: 'size', status: 'pass', title: 'Size', detail: `${kb} KB, under Gmail's 102 KB clipping limit.` },
  )

  const missingAlt = [...body.matchAll(/<img\b[^>]*>/gi)].filter((m) => !/\balt\s*=\s*["'][^"']+["']/i.test(m[0])).length
  if (missingAlt > 0) items.push({ id: 'alt', status: 'warn', title: `${plural(missingAlt, 'image')} without alt text`, detail: 'Many inboxes block images until the reader allows them; alt text is what they see meanwhile.' })

  items.push(...linkChecks(body))
  return items
}

export type TxtResolver = (hostname: string) => Promise<string[][]>

// The review runs on every render of a draft's page; a DMARC record does not change by the minute.
const TXT_CACHE_MS = 10 * 60_000
const txtCache = new Map<string, { at: number; result: Promise<string[][]> }>()

function defaultResolver(): TxtResolver {
  const resolver = new Resolver({ timeout: 2000, tries: 1 })
  return (hostname) => {
    const hit = txtCache.get(hostname)
    if (hit && Date.now() - hit.at < TXT_CACHE_MS) return hit.result
    const result = resolver.resolveTxt(hostname)
    txtCache.set(hostname, { at: Date.now(), result })
    // A timeout is worth retrying on the next render rather than remembering.
    result.catch((err: { code?: string }) => {
      if (err.code !== 'ENOTFOUND' && err.code !== 'ENODATA') txtCache.delete(hostname)
    })
    return result
  }
}

async function hasDmarc(domain: string, resolveTxt: TxtResolver): Promise<boolean | null> {
  // A subdomain without its own record falls under the organizational domain's policy.
  const labels = domain.split('.')
  const candidates = labels.length > 2 ? [domain, labels.slice(-2).join('.')] : [domain]
  for (const candidate of candidates) {
    try {
      const records = await resolveTxt(`_dmarc.${candidate}`)
      if (records.some((r) => r.join('').toLowerCase().startsWith('v=dmarc1'))) return true
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code !== 'ENOTFOUND' && code !== 'ENODATA') return null
    }
  }
  return false
}

export async function reviewSender(organizationId: string, from: string, resolveTxt: TxtResolver = defaultResolver()): Promise<ReviewItem[]> {
  try {
    await resolveFrom(organizationId, from)
  } catch (err) {
    if (!(err instanceof SendError)) throw err
    return [{ id: 'sender', status: 'fail', title: 'Sender is not verified', detail: err.message }]
  }
  const domain = domainOf(from)
  if (MAILBOX_PROVIDERS.has(domain)) {
    return [{ id: 'sender', status: 'warn', title: `Sending as @${domain}`, detail: `${domain} publishes a DMARC policy that fails mail sent through anyone else's servers, so most of this campaign will be rejected or filtered. Send from a domain you own.` }]
  }
  const items: ReviewItem[] = [{ id: 'sender', status: 'pass', title: 'Sender', detail: `${from} is verified.` }]
  const dmarc = await hasDmarc(domain, resolveTxt)
  if (dmarc === false) {
    items.push({ id: 'dmarc', status: 'warn', title: `No DMARC record for ${domain}`, detail: `Gmail and Yahoo require one from bulk senders. Add a TXT record at _dmarc.${domain}, for example "v=DMARC1; p=none;".` })
  } else if (dmarc) {
    items.push({ id: 'dmarc', status: 'pass', title: 'DMARC', detail: `${domain} publishes a DMARC policy.` })
  }
  return items
}

export async function reviewCampaign(organizationId: string, campaign: Campaign, deps: { resolveTxt?: TxtResolver } = {}): Promise<ReviewItem[]> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { postalAddress: true } })
  let resolved: { html: string; text: string | null } = { html: campaign.html ?? '', text: campaign.text }
  try {
    resolved = await resolveCampaignContent(organizationId, campaign)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  // Preview text lives in the campaign's own html even when the body comes from a template.
  const content = reviewContent({ subject: campaign.subject, previewText: readSetup(campaign.html).previewText, html: resolved.html, text: resolved.text, postalAddress: org.postalAddress })
  const sender = campaign.from ? await reviewSender(organizationId, campaign.from, deps.resolveTxt) : []
  return [...sender, ...content]
}
