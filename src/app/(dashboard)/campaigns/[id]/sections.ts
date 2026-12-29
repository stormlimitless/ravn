import { stripSetup } from '@/lib/campaigns/audience-targeting'

export const SECTION_IDS = ['to', 'from', 'subject', 'test', 'schedule', 'content'] as const
export type SectionId = (typeof SECTION_IDS)[number]

export const SECTION_LABELS: Record<SectionId, string> = { to: 'To', from: 'From', subject: 'Subject', test: 'A/B test', schedule: 'Send time', content: 'Content' }
// Mailchimp labels the content button after the thing being edited rather than the section.
export const SECTION_EDIT_LABELS: Record<SectionId, string> = { to: 'Edit To', from: 'Edit From', subject: 'Edit Subject', test: 'Edit A/B test', schedule: 'Edit Send time', content: 'Edit design' }
export const SECTION_PROMPTS: Record<SectionId, string> = {
  to: 'Who are you sending this email to?',
  from: 'Who is sending this email?',
  subject: 'What is the subject line for this email?',
  test: 'Send other subject lines to part of the audience first, then send the one that does best to everyone else.',
  schedule: 'When should this email go out?',
  content: 'Design the content for your email.',
}

// A send time always exists — no choice means "now" — and an A/B test is optional, so neither
// section blocks the Send button. The other four have to be answered before anything can leave.
export const REQUIRED_SECTIONS: SectionId[] = ['to', 'from', 'subject', 'content']

export type CampaignSnapshot = {
  state: string
  listId: string | null
  recipients: number
  from: string
  subject: string
  scheduledAt: Date | null
  html: string | null
  // A draft made by the older editor can still draw its content from a template instead of its own
  // html; that is content too, so it must not read as an unfinished section.
  templateId: string | null
}

export function isSectionId(value: string | undefined): value is SectionId {
  return !!value && (SECTION_IDS as readonly string[]).includes(value)
}

// A campaign always carries html (the input schema demands content), and the block builder emits a
// full document even for zero blocks, so "has content" has to look past the scaffolding.
export function hasContent(html: string | null): boolean {
  if (!html) return false
  const body = stripSetup(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  if (/<(img|hr)\b/i.test(body)) return true
  return body.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0
}

export function sectionComplete(id: SectionId, campaign: CampaignSnapshot): boolean {
  switch (id) {
    case 'to':
      return !!campaign.listId && campaign.recipients > 0
    case 'from':
      return /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(campaign.from.trim())
    case 'subject':
      return campaign.subject.trim().length > 0
    case 'schedule':
    case 'test':
      return true
    case 'content':
      return !!campaign.templateId || hasContent(campaign.html)
  }
}

export type SectionState = { id: SectionId; complete: boolean; required: boolean }

export function sectionStates(campaign: CampaignSnapshot): SectionState[] {
  return SECTION_IDS.map((id) => ({ id, complete: sectionComplete(id, campaign), required: REQUIRED_SECTIONS.includes(id) }))
}

export function isReadyToSend(campaign: CampaignSnapshot): boolean {
  return REQUIRED_SECTIONS.every((id) => sectionComplete(id, campaign))
}

const BLOCKERS: Partial<Record<SectionId, string>> = {
  to: 'Choose an audience with at least one eligible recipient.',
  from: 'Choose a from address.',
  subject: 'Enter a subject line.',
  schedule: 'Choose a send time.',
  content: 'Add some content to the email.',
}

// The Send button's disabled state is cosmetic — a POST straight at the action would bypass it — so
// the same rules are the gate in the action too.
export function sendBlocker(campaign: CampaignSnapshot): string | null {
  if (campaign.state !== 'draft') return 'Only drafts can be sent.'
  const incomplete = REQUIRED_SECTIONS.find((id) => !sectionComplete(id, campaign))
  return incomplete ? (BLOCKERS[incomplete] ?? null) : null
}
