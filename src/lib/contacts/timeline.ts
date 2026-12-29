import type { MessageState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export type TimelineItem =
  | { kind: 'created'; at: Date; source: string }
  | { kind: 'subscribed' | 'unsubscribed'; at: Date; list: { name: string; slug: string } }
  | { kind: 'sent'; at: Date; message: { id: string; subject: string; state: MessageState }; campaignId: string | null }
  | { kind: 'opened' | 'bounced' | 'complained' | 'unsubscribe'; at: Date; message: { id: string; subject: string } }
  | { kind: 'clicked'; at: Date; message: { id: string; subject: string }; link: string | null }
  | { kind: 'event'; at: Date; id: string; name: string; properties: unknown }
  | { kind: 'automation'; at: Date; automation: { id: string; name: string } }

export type Engagement = { received: number; opened: number; clicked: number; lastOpenedAt: Date | null; lastClickedAt: Date | null }

const EVENT_KINDS = { open: 'opened', click: 'clicked', bounce: 'bounced', complaint: 'complained', unsubscribe: 'unsubscribe' } as const

function clickedLink(payload: unknown): string | null {
  const link = (payload as { click?: { link?: unknown } } | null)?.click?.link
  return typeof link === 'string' ? link : null
}

/**
 * Everything that happened to one contact, newest first: what they were sent and did with it, the
 * lists they joined and left, the events the app recorded and the automations that picked them up.
 */
export async function contactTimeline(organizationId: string, contactId: string, limit = 100): Promise<{ items: TimelineItem[]; engagement: Engagement }> {
  const [contact, memberships, messages, events, runs] = await Promise.all([
    prisma.contact.findFirst({ where: { id: contactId, organizationId }, select: { createdAt: true, source: true } }),
    prisma.listMembership.findMany({ where: { organizationId, contactId }, select: { status: true, subscribedAt: true, unsubscribedAt: true, list: { select: { name: true, slug: true } } } }),
    prisma.message.findMany({
      where: { organizationId, contactId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        subject: true,
        state: true,
        createdAt: true,
        campaignId: true,
        events: { where: { type: { in: ['open', 'click', 'bounce', 'complaint', 'unsubscribe'] }, automated: false }, orderBy: { occurredAt: 'desc' }, select: { type: true, payload: true, occurredAt: true } },
      },
    }),
    prisma.event.findMany({ where: { organizationId, contactId }, orderBy: { occurredAt: 'desc' }, take: limit, select: { id: true, name: true, properties: true, occurredAt: true } }),
    prisma.automationRun.findMany({ where: { organizationId, contactId }, orderBy: { startedAt: 'desc' }, take: limit, select: { startedAt: true, automation: { select: { id: true, name: true } } } }),
  ])
  if (!contact) return { items: [], engagement: { received: 0, opened: 0, clicked: 0, lastOpenedAt: null, lastClickedAt: null } }

  const items: TimelineItem[] = [{ kind: 'created', at: contact.createdAt, source: contact.source }]
  for (const m of memberships) {
    items.push({ kind: 'subscribed', at: m.subscribedAt, list: m.list })
    if (m.status !== 'subscribed' && m.unsubscribedAt) items.push({ kind: 'unsubscribed', at: m.unsubscribedAt, list: m.list })
  }
  const engagement: Engagement = { received: 0, opened: 0, clicked: 0, lastOpenedAt: null, lastClickedAt: null }
  for (const m of messages) {
    const message = { id: m.id, subject: m.subject }
    items.push({ kind: 'sent', at: m.createdAt, message: { ...message, state: m.state }, campaignId: m.campaignId })
    if (['sent', 'delivered', 'bounced', 'complained'].includes(m.state)) engagement.received++
    // A reader who opens the same email five times is one open in the summary, five rows here.
    let opened = false
    let clicked = false
    for (const e of m.events) {
      const kind = EVENT_KINDS[e.type as keyof typeof EVENT_KINDS]
      if (kind === 'clicked') {
        items.push({ kind, at: e.occurredAt, message, link: clickedLink(e.payload) })
        clicked = true
        if (!engagement.lastClickedAt || e.occurredAt > engagement.lastClickedAt) engagement.lastClickedAt = e.occurredAt
      } else {
        items.push({ kind, at: e.occurredAt, message })
        if (kind === 'opened') {
          opened = true
          if (!engagement.lastOpenedAt || e.occurredAt > engagement.lastOpenedAt) engagement.lastOpenedAt = e.occurredAt
        }
      }
    }
    if (opened) engagement.opened++
    if (clicked) engagement.clicked++
  }
  for (const e of events) items.push({ kind: 'event', at: e.occurredAt, id: e.id, name: e.name, properties: e.properties })
  for (const r of runs) items.push({ kind: 'automation', at: r.startedAt, automation: r.automation })

  items.sort((a, b) => b.at.getTime() - a.at.getTime())
  return { items: items.slice(0, limit), engagement }
}
