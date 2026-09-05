import { readFileSync } from 'node:fs'
import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { handleSesEvent } from '@/worker/handlers/ses-event'

let f: Awaited<ReturnType<typeof createCampaignFixture>>

async function fixture(name: string, messageId: string) {
  const msg = await testPrisma.message.findUniqueOrThrow({ where: { id: messageId } })
  const recipient = msg.to[0]
  let content = readFileSync(new URL(`../fixtures/ses-events/${name}.json`, import.meta.url), 'utf8')
  content = content.replace('MESSAGE_ID', messageId)
  // Replace hardcoded recipients with actual message recipients
  content = content.replace(/bounce@simulator\.amazonses\.com/g, recipient)
  content = content.replace(/complaint@simulator\.amazonses\.com/g, recipient)
  return content
}

async function sentTo(contactId: string) {
  return testPrisma.message.create({ data: { organizationId: f.orgId, to: ['x@simulator.amazonses.com'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'sent', sesMessageId: `ses-${contactId}`, sentAt: new Date(), contactId } })
}

async function ingest(name: string, messageId: string) {
  const raw = await testPrisma.sesEventRaw.create({ data: { organizationId: f.orgId, body: await fixture(name, messageId) } })
  await handleSesEvent({ rawId: raw.id })
}

const status = async (id: string) => (await testPrisma.contact.findUniqueOrThrow({ where: { id } })).status

beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture({ contacts: 4 })
})

test('permanent bounce marks the contact bounced, transient does not', async () => {
  const [a, b] = f.contactIds
  await ingest('bounce-permanent', (await sentTo(a)).id)
  await ingest('bounce-transient', (await sentTo(b)).id)
  expect(await status(a)).toBe('bounced')
  expect(await status(b)).toBe('active')
})

test('complaint marks the contact complained', async () => {
  const c = f.contactIds[2]
  await ingest('complaint', (await sentTo(c)).id)
  expect(await status(c)).toBe('complained')
})

test('an unsubscribed contact keeps that status and messages without a contact are unaffected', async () => {
  const d = f.contactIds[3]
  await testPrisma.contact.update({ where: { id: d }, data: { status: 'unsubscribed' } })
  await ingest('bounce-permanent', (await sentTo(d)).id)
  expect(await status(d)).toBe('unsubscribed')
  const orphan = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['o@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'sent', sesMessageId: 'ses-orphan' } })
  await ingest('bounce-permanent', orphan.id)
  expect(await testPrisma.suppression.count()).toBe(2)
})
