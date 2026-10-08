import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { createTemplate } from '@/lib/email/templates'
import { archiveCampaign, cancelCampaign, createCampaign, deleteCampaign, getCampaign, listCampaigns, resolveCampaignContent, scheduleCampaign, unarchiveCampaign, updateCampaign } from '@/lib/campaigns/campaigns'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue
const base = () => ({ name: 'Launch', subject: 'Hi {{contact.firstName}}', from: 'News@acme.io', listId: f.listId, html: '<p>Hello {{contact.firstName}}</p>' })

beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture({ contacts: 2 })
  queue = new MemoryQueue()
})

test('create, update and list drafts with reference checks', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  expect(c).toMatchObject({ state: 'draft', from: 'news@acme.io', templateId: null, html: '<p>Hello {{contact.firstName}}</p>' })
  const updated = await updateCampaign(f.orgId, c.id, { ...base(), name: 'Launch 2', tagFilter: 'vip' })
  expect(updated).toMatchObject({ name: 'Launch 2', tagFilter: 'vip' })
  await expect(createCampaign(f.orgId, f.userId, { ...base(), listId: 'nope' })).rejects.toMatchObject({ code: 'list_not_found' })
  await expect(createCampaign(f.orgId, f.userId, { ...base(), html: null, templateId: 'nope' })).rejects.toMatchObject({ code: 'template_not_found' })
  await expect(updateCampaign(f.orgId, 'missing', base())).rejects.toMatchObject({ code: 'not_found' })
  const page = await listCampaigns(f.orgId)
  expect(page.items.map((x) => x.id)).toEqual([c.id])
  const other = await createCampaignFixture({ slug: 'other' })
  expect(await getCampaign(other.orgId, c.id)).toBeNull()
})

test('scheduling validates, snapshots template content and enqueues a delayed singleton job', async () => {
  const template = await createTemplate(f.orgId, { slug: 'promo', name: 'Promo', subject: 'ignored', html: '<p>Promo for {{contact.email}}</p>', text: 'Promo {{contact.email}}' })
  const c = await createCampaign(f.orgId, f.userId, { ...base(), html: null, templateId: template.id })
  expect(await resolveCampaignContent(f.orgId, c)).toEqual({ subject: 'Hi {{contact.firstName}}', html: '<p>Promo for {{contact.email}}</p>', text: 'Promo {{contact.email}}', templateVersionId: template.currentVersion.id })
  const at = new Date(Date.now() + 3_600_000)
  const scheduled = await scheduleCampaign(f.orgId, c.id, at, { queue })
  expect(scheduled).toMatchObject({ state: 'scheduled', scheduledAt: at, html: '<p>Promo for {{contact.email}}</p>', text: 'Promo {{contact.email}}', templateVersionId: template.currentVersion.id })
  expect(queue.jobs).toEqual([{ name: 'campaign.send', data: { campaignId: c.id }, options: { startAfter: at, singletonKey: `${c.id}:${at.toISOString()}`, expireInSeconds: 6 * 3600 } }])
  await expect(updateCampaign(f.orgId, c.id, base())).rejects.toMatchObject({ code: 'invalid_state' })
  expect(await getCampaign(f.orgId, c.id)).toMatchObject({ html: scheduled.html, text: scheduled.text, templateVersionId: scheduled.templateVersionId })
  await expect(scheduleCampaign(f.orgId, c.id, at, { queue })).rejects.toMatchObject({ code: 'invalid_state' })
  expect(await resolveCampaignContent(f.orgId, scheduled)).toMatchObject({ html: '<p>Promo for {{contact.email}}</p>' })
})

test('scheduling rejects bad from, render errors, empty audiences and past times', async () => {
  const past = await createCampaign(f.orgId, f.userId, base())
  await expect(scheduleCampaign(f.orgId, past.id, new Date(Date.now() - 120_000), { queue })).rejects.toMatchObject({ code: 'invalid_schedule' })
  const badFrom = await createCampaign(f.orgId, f.userId, { ...base(), from: 'x@other.io' })
  await expect(scheduleCampaign(f.orgId, badFrom.id, new Date(), { queue })).rejects.toMatchObject({ code: 'invalid_from' })
  const badHtml = await createCampaign(f.orgId, f.userId, { ...base(), html: '{{#if}}' })
  await expect(scheduleCampaign(f.orgId, badHtml.id, new Date(), { queue })).rejects.toMatchObject({ code: 'render_error' })
  const empty = await createCampaign(f.orgId, f.userId, { ...base(), tagFilter: 'nobody' })
  await expect(scheduleCampaign(f.orgId, empty.id, new Date(), { queue })).rejects.toMatchObject({ code: 'empty_audience' })
  expect(queue.jobs).toEqual([])
  expect((await getCampaign(f.orgId, empty.id))?.state).toBe('draft')
})

test('an enqueue failure puts the campaign back into draft', async () => {
  const template = await createTemplate(f.orgId, { slug: 'promo2', name: 'Promo2', subject: 'ignored', html: '<p>Hi {{contact.email}}</p>', text: 'Hi {{contact.email}}' })
  const c = await createCampaign(f.orgId, f.userId, { ...base(), html: null, templateId: template.id })
  const failing = { enqueue: async () => { throw new Error('boom') } }
  await expect(scheduleCampaign(f.orgId, c.id, new Date(), { queue: failing })).rejects.toThrow('boom')
  expect(await getCampaign(f.orgId, c.id)).toMatchObject({ state: 'draft', html: null, text: null, templateVersionId: null })
})

test('cancel works from scheduled and sending, fails queued messages, rejects drafts', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  await expect(cancelCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  expect((await cancelCampaign(f.orgId, c.id)).state).toBe('cancelled')

  const d = await createCampaign(f.orgId, f.userId, base())
  await scheduleCampaign(f.orgId, d.id, new Date(), { queue })
  await testPrisma.campaign.update({ where: { id: d.id }, data: { state: 'sending' } })
  const queued = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c0@x.io'], from: 'news@acme.io', subject: 's', html: 'h', text: 't', campaignId: d.id } })
  const sent = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c1@x.io'], from: 'news@acme.io', subject: 's', html: 'h', text: 't', campaignId: d.id, state: 'sent' } })
  expect((await cancelCampaign(f.orgId, d.id)).state).toBe('cancelled')
  expect(await testPrisma.message.findUniqueOrThrow({ where: { id: queued.id } })).toMatchObject({ state: 'failed', error: 'campaign_cancelled' })
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: sent.id } })).state).toBe('sent')
  await expect(cancelCampaign(f.orgId, d.id)).rejects.toMatchObject({ code: 'invalid_state' })
})

test('cancel rejects a sent campaign and leaves its queued message untouched', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  const queued = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c0@x.io'], from: 'news@acme.io', subject: 's', html: 'h', text: 't', campaignId: c.id } })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { state: 'sent' } })
  await expect(cancelCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: queued.id } })).state).toBe('queued')
})

test('archive hides a campaign from the default list and unarchive restores it', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  await expect(listCampaigns(f.orgId)).resolves.toMatchObject({ items: [{ id: c.id }] })

  const archived = await archiveCampaign(f.orgId, c.id)
  expect(archived.archivedAt).not.toBeNull()
  await expect(listCampaigns(f.orgId)).resolves.toMatchObject({ items: [] })
  await expect(listCampaigns(f.orgId, { archived: true })).resolves.toMatchObject({ items: [{ id: c.id }] })
  await expect(archiveCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })

  const restored = await unarchiveCampaign(f.orgId, c.id)
  expect(restored.archivedAt).toBeNull()
  await expect(listCampaigns(f.orgId)).resolves.toMatchObject({ items: [{ id: c.id }] })
  await expect(unarchiveCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })
})

test('archive rejects scheduled and sending campaigns', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  await expect(archiveCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { state: 'sending' } })
  await expect(archiveCampaign(f.orgId, c.id)).rejects.toMatchObject({ code: 'invalid_state' })
})

test('delete removes a draft or cancelled campaign but refuses sent or scheduled ones', async () => {
  const draft = await createCampaign(f.orgId, f.userId, base())
  await deleteCampaign(f.orgId, draft.id)
  expect(await getCampaign(f.orgId, draft.id)).toBeNull()

  const cancelled = await createCampaign(f.orgId, f.userId, base())
  await scheduleCampaign(f.orgId, cancelled.id, new Date(), { queue })
  await cancelCampaign(f.orgId, cancelled.id)
  await deleteCampaign(f.orgId, cancelled.id)
  expect(await getCampaign(f.orgId, cancelled.id)).toBeNull()

  const sent = await createCampaign(f.orgId, f.userId, base())
  await scheduleCampaign(f.orgId, sent.id, new Date(), { queue })
  await testPrisma.campaign.update({ where: { id: sent.id }, data: { state: 'sent' } })
  await expect(deleteCampaign(f.orgId, sent.id)).rejects.toMatchObject({ code: 'invalid_state' })
  await expect(deleteCampaign(f.orgId, 'missing')).rejects.toMatchObject({ code: 'not_found' })
})

test('cross-org access is rejected as not_found', async () => {
  const c = await createCampaign(f.orgId, f.userId, base())
  const other = await createCampaignFixture({ slug: 'other2' })
  await expect(updateCampaign(other.orgId, c.id, { ...base(), listId: other.listId })).rejects.toMatchObject({ code: 'not_found' })
  await expect(scheduleCampaign(other.orgId, c.id, new Date(), { queue })).rejects.toMatchObject({ code: 'not_found' })
  await expect(cancelCampaign(other.orgId, c.id)).rejects.toMatchObject({ code: 'not_found' })
  await expect(archiveCampaign(other.orgId, c.id)).rejects.toMatchObject({ code: 'not_found' })
  await expect(unarchiveCampaign(other.orgId, c.id)).rejects.toMatchObject({ code: 'not_found' })
  await expect(deleteCampaign(other.orgId, c.id)).rejects.toMatchObject({ code: 'not_found' })
})
