import { expect, test } from 'vitest'
import { hasContent, isSectionId, REQUIRED_SECTIONS, sectionComplete, sectionStates, sendBlocker, type CampaignSnapshot } from '@/app/(dashboard)/campaigns/[id]/sections'
import { writeSetup } from '@/lib/campaigns/audience-targeting'
import { blocksToHtml } from '@/lib/campaigns/blocks'

const ready: CampaignSnapshot = {
  state: 'draft',
  listId: 'list1',
  recipients: 3,
  from: 'sam@example.com',
  subject: 'Hello',
  scheduledAt: null,
  html: '<html><body><p>Hi</p></body></html>',
  templateId: null,
}

test('every section of a filled-in draft is complete', () => {
  expect(sectionStates(ready).filter((s) => !s.complete)).toEqual([])
  expect(sendBlocker(ready)).toBeNull()
})

test('an audience with no eligible recipients leaves the To section open', () => {
  expect(sectionComplete('to', { ...ready, recipients: 0 })).toBe(false)
  expect(sectionComplete('to', { ...ready, listId: null })).toBe(false)
  expect(sendBlocker({ ...ready, recipients: 0 })).toMatch(/eligible recipient/)
})

test('the From section needs an address that looks like an email', () => {
  expect(sectionComplete('from', { ...ready, from: '' })).toBe(false)
  expect(sectionComplete('from', { ...ready, from: 'sam' })).toBe(false)
  expect(sectionComplete('from', { ...ready, from: 'sam@example' })).toBe(false)
  expect(sectionComplete('from', { ...ready, from: ' sam@example.com ' })).toBe(true)
})

test('a blank subject is incomplete', () => {
  expect(sectionComplete('subject', { ...ready, subject: '   ' })).toBe(false)
  expect(sendBlocker({ ...ready, subject: '' })).toMatch(/subject/)
})

test('send time is informational and never required', () => {
  expect(sectionComplete('schedule', { ...ready, scheduledAt: null })).toBe(true)
  expect(REQUIRED_SECTIONS).not.toContain('schedule')
  expect(sectionStates(ready).find((s) => s.id === 'schedule')?.required).toBe(false)
})

test('content is incomplete while the document is only scaffolding', () => {
  expect(hasContent(null)).toBe(false)
  expect(hasContent('')).toBe(false)
  // An empty block builder still emits a full document plus its own marker comment.
  expect(hasContent(blocksToHtml([]))).toBe(false)
  expect(hasContent(writeSetup(blocksToHtml([]), { previewText: 'Peek', excludeKind: 'none', excludeValue: '', personalizeTo: false, toMergeTag: '*|FNAME|*' }))).toBe(false)
  expect(hasContent(blocksToHtml([{ id: 'b1', type: 'paragraph', text: 'Hello there' }]))).toBe(true)
  expect(hasContent(blocksToHtml([{ id: 'b1', type: 'image', src: 'https://x/y.png', alt: '', href: '' }]))).toBe(true)
  expect(hasContent('<html><body><div>&nbsp;</div></body></html>')).toBe(false)
})

test('a draft that still points at a template counts as having content', () => {
  expect(sectionComplete('content', { ...ready, html: null, templateId: 'tpl1' })).toBe(true)
  expect(sendBlocker({ ...ready, html: null, templateId: 'tpl1' })).toBeNull()
})

test('only a draft may send, whatever the sections say', () => {
  expect(sendBlocker({ ...ready, state: 'sent' })).toMatch(/drafts/)
  expect(sendBlocker({ ...ready, state: 'scheduled' })).toMatch(/drafts/)
})

test('an incomplete campaign reports the first blocking section', () => {
  expect(sendBlocker({ ...ready, recipients: 0, subject: '' })).toMatch(/eligible recipient/)
  expect(sendBlocker({ ...ready, html: null })).toMatch(/content/)
})

test('isSectionId guards the ?section= query value', () => {
  expect(isSectionId('to')).toBe(true)
  expect(isSectionId('content')).toBe(true)
  expect(isSectionId('nope')).toBe(false)
  expect(isSectionId(undefined)).toBe(false)
})
