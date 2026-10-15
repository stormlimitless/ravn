import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { upsertContact } from '@/lib/contacts/contacts'
import { DEFAULT_SECTION, getSetupGuide, guideComplete, sectionProgress } from '@/lib/setup-guide'

const NOTHING_DONE = { awsConnected: false, identityVerified: false, eventsConfirmed: false }

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('a fresh organization has every task outstanding', async () => {
  const sections = await getSetupGuide(orgId, NOTHING_DONE)
  expect(sections.map((s) => s.id)).toEqual([DEFAULT_SECTION, 'audience', 'automate'])
  expect(sections.flatMap((s) => s.tasks).every((t) => !t.done)).toBe(true)
  expect(guideComplete(sections)).toBe(false)
  expect(sectionProgress(sections[0])).toEqual({ done: 0, total: 3 })
})

test('the basics section reflects the flags it is given', async () => {
  const sections = await getSetupGuide(orgId, { awsConnected: true, identityVerified: true, eventsConfirmed: false })
  expect(sectionProgress(sections[0])).toEqual({ done: 2, total: 3 })
  expect(sections[0].tasks.find((t) => t.id === 'events')?.done).toBe(false)
})

test('adding a contact ticks only that task', async () => {
  await createList(orgId, { name: 'News' })
  await upsertContact(orgId, { email: 'ola@example.com', source: 'manual' })
  const sections = await getSetupGuide(orgId, NOTHING_DONE)
  const audience = sections.find((s) => s.id === 'audience')!
  expect(audience.tasks.find((t) => t.id === 'contacts')?.done).toBe(true)
  expect(audience.tasks.find((t) => t.id === 'campaign')?.done).toBe(false)
  expect(sectionProgress(audience)).toEqual({ done: 1, total: 3 })
})

test('progress is scoped to the organization', async () => {
  const other = (await createTestOrg({ slug: 'other', email: 'o@example.com' })).org.id
  await upsertContact(orgId, { email: 'ola@example.com', source: 'manual' })
  const theirs = await getSetupGuide(other, NOTHING_DONE)
  expect(theirs.find((s) => s.id === 'audience')!.tasks.find((t) => t.id === 'contacts')?.done).toBe(false)
})

test('every task points somewhere and says what it does', async () => {
  const tasks = (await getSetupGuide(orgId, NOTHING_DONE)).flatMap((s) => s.tasks)
  expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length)
  for (const task of tasks) {
    expect(task.href.startsWith('/')).toBe(true)
    expect(task.cta.length).toBeGreaterThan(0)
    expect(task.description.length).toBeGreaterThan(0)
  }
})
