import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createCampaign } from '@/lib/campaigns/campaigns'
import { reviewCampaign, reviewSender, type TxtResolver } from '@/lib/campaigns/review'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture({ contacts: 1 })
})

const notFound = Object.assign(new Error('queryTxt ENOTFOUND'), { code: 'ENOTFOUND' })
const dns = (records: Record<string, string[][]>): TxtResolver => async (host) => {
  if (records[host]) return records[host]
  throw notFound
}

test('a verified sender with DMARC on the organizational domain passes', async () => {
  const items = await reviewSender(f.orgId, 'news@mail.acme.io', dns({ '_dmarc.acme.io': [['v=DMARC1; p=none;']] }))
  expect(items.map((i) => [i.id, i.status])).toEqual([['sender', 'pass'], ['dmarc', 'pass']])
})

test('a missing DMARC record is a warning and a DNS failure says nothing', async () => {
  expect((await reviewSender(f.orgId, 'news@acme.io', dns({}))).find((i) => i.id === 'dmarc')).toMatchObject({ status: 'warn', title: 'No DMARC record for acme.io' })
  const broken: TxtResolver = async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }) }
  expect((await reviewSender(f.orgId, 'news@acme.io', broken)).map((i) => i.id)).toEqual(['sender'])
})

test('an unverified or free-mail sender is reported', async () => {
  expect((await reviewSender(f.orgId, 'me@other.io', dns({})))[0]).toMatchObject({ id: 'sender', status: 'fail' })
  await testPrisma.sendingIdentity.create({ data: { organizationId: f.orgId, type: 'email', value: 'someone@gmail.com', status: 'verified' } })
  expect((await reviewSender(f.orgId, 'someone@gmail.com', dns({})))[0]).toMatchObject({ id: 'sender', status: 'warn', title: 'Sending as @gmail.com' })
})

test('reviewCampaign reads the postal address from the organization', async () => {
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Spring news', from: 'news@acme.io', listId: f.listId, html: '<p>Hello</p>' })
  const before = await reviewCampaign(f.orgId, c, { resolveTxt: dns({}) })
  expect(before.find((i) => i.id === 'address')?.status).toBe('warn')
  await testPrisma.organization.update({ where: { id: f.orgId }, data: { postalAddress: 'Acme AS, Oslo' } })
  const after = await reviewCampaign(f.orgId, c, { resolveTxt: dns({}) })
  expect(after.find((i) => i.id === 'address')?.status).toBe('pass')
})
