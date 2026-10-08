import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { addIdentity, dnsRecordsFor, refreshIdentity, saveAwsCredentials, setupEventPublishing, refreshAccount } from '@/lib/ses/setup'
import { requeueStuckMessages, syncOrganization } from '@/lib/ses/sync'
import { MemoryQueue } from '@/lib/queue/memory'
import { decrypt } from '@/lib/crypto/aes'

type Call = { name: string; input: Record<string, unknown> }

function fakeClients(responses: Record<string, (input: Record<string, unknown>) => unknown>, publicUrl = 'https://ravn.example.com') {
  const calls: Call[] = []
  const send = async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
    calls.push({ name: cmd.constructor.name, input: cmd.input })
    const handler = responses[cmd.constructor.name]
    if (!handler) throw new Error(`Unexpected command ${cmd.constructor.name}`)
    return handler(cmd.input)
  }
  const clients = { ses: { send }, sns: { send }, region: 'eu-west-1' } as never
  return { calls, deps: { clients: async () => clients, publicUrl } }
}

let orgId: string
beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('saves encrypted credentials', async () => {
  await saveAwsCredentials(orgId, { accessKeyId: 'AKIA', secretAccessKey: 'shh', region: 'eu-west-1' })
  const row = await testPrisma.awsCredential.findUniqueOrThrow({ where: { organizationId: orgId } })
  expect(row.secretEncrypted).not.toContain('shh')
  expect(decrypt(row.secretEncrypted)).toBe('shh')
})

test('adds a domain identity, stores dkim tokens, refreshes status', async () => {
  const { calls, deps } = fakeClients({
    CreateEmailIdentityCommand: () => ({ IdentityType: 'DOMAIN', VerifiedForSendingStatus: false, DkimAttributes: { Tokens: ['t1', 't2', 't3'], Status: 'PENDING' } }),
    GetEmailIdentityCommand: () => ({ VerifiedForSendingStatus: true, DkimAttributes: { Tokens: ['t1', 't2', 't3'], Status: 'SUCCESS' }, MailFromAttributes: { MailFromDomain: 'mail.acme.io' } }),
  })
  const identity = await addIdentity(orgId, 'Acme.io', deps)
  expect(identity).toMatchObject({ type: 'domain', value: 'acme.io', status: 'pending', dkimTokens: ['t1', 't2', 't3'], isDefault: true })
  expect(calls[0]).toEqual({ name: 'CreateEmailIdentityCommand', input: { EmailIdentity: 'acme.io' } })
  const refreshed = await refreshIdentity(orgId, identity.id, deps)
  expect(refreshed.status).toBe('verified')
  expect(refreshed.dkimStatus).toBe('SUCCESS')
  expect(refreshed.mailFromDomain).toBe('mail.acme.io')
  expect(dnsRecordsFor(refreshed, 'eu-west-1')).toEqual([
    { type: 'CNAME', name: 't1._domainkey.acme.io', value: 't1.dkim.amazonses.com' },
    { type: 'CNAME', name: 't2._domainkey.acme.io', value: 't2.dkim.amazonses.com' },
    { type: 'CNAME', name: 't3._domainkey.acme.io', value: 't3.dkim.amazonses.com' },
    { type: 'MX', name: 'mail.acme.io', value: '10 feedback-smtp.eu-west-1.amazonses.com' },
    { type: 'TXT', name: 'mail.acme.io', value: 'v=spf1 include:amazonses.com ~all' },
  ])
})

test('adding an identity that already exists in the AWS account adopts its current status', async () => {
  const exists = () => { const e = new Error('exists'); e.name = 'AlreadyExistsException'; throw e }
  const { deps } = fakeClients({
    CreateEmailIdentityCommand: exists,
    GetEmailIdentityCommand: () => ({ VerifiedForSendingStatus: true, DkimAttributes: { Tokens: ['t1'], Status: 'SUCCESS' } }),
  })
  const identity = await addIdentity(orgId, 'acme.io', deps)
  expect(identity).toMatchObject({ type: 'domain', value: 'acme.io', status: 'verified', dkimTokens: ['t1'] })
})

test('email identity has no dkim records and second identity is not default', async () => {
  const { deps } = fakeClients({
    CreateEmailIdentityCommand: () => ({ IdentityType: 'EMAIL_ADDRESS', VerifiedForSendingStatus: false, DkimAttributes: {} }),
  })
  const first = await addIdentity(orgId, 'a@acme.io', deps)
  const second = await addIdentity(orgId, 'b@acme.io', deps)
  expect(first.type).toBe('email')
  expect(first.isDefault).toBe(true)
  expect(second.isDefault).toBe(false)
  expect(dnsRecordsFor(first, 'eu-west-1')).toEqual([])
})

test('event publishing setup is idempotent and stores arns', async () => {
  const { calls, deps } = fakeClients({
    CreateConfigurationSetCommand: () => ({}),
    CreateTopicCommand: () => ({ TopicArn: 'arn:aws:sns:eu-west-1:123:ravn-acme' }),
    SetTopicAttributesCommand: () => ({}),
    CreateConfigurationSetEventDestinationCommand: () => ({}),
    SubscribeCommand: () => ({ SubscriptionArn: 'pending confirmation' }),
  })
  const config = await setupEventPublishing(orgId, deps)
  expect(config).toMatchObject({ configurationSetName: 'ravn-acme', snsTopicArn: 'arn:aws:sns:eu-west-1:123:ravn-acme', status: 'pending' })
  expect(config.webhookSecret).toHaveLength(43)
  const subscribe = calls.find((c) => c.name === 'SubscribeCommand')!
  expect(subscribe.input.Protocol).toBe('https')
  expect(subscribe.input.Endpoint).toBe(`https://ravn.example.com/api/ses/events/${orgId}/${config.webhookSecret}`)
  const destination = calls.find((c) => c.name === 'CreateConfigurationSetEventDestinationCommand')!
  expect((destination.input.EventDestination as { MatchingEventTypes: string[] }).MatchingEventTypes).toEqual(['SEND', 'DELIVERY', 'BOUNCE', 'COMPLAINT', 'REJECT', 'OPEN', 'CLICK', 'RENDERING_FAILURE'])
  const attributes = calls.filter((c) => c.name === 'SetTopicAttributesCommand')
  const topicPolicy = attributes.find((c) => c.input.AttributeName === 'Policy')!
  expect(topicPolicy.input.AttributeValue as string).toContain('ses.amazonaws.com')
  expect(topicPolicy.input.AttributeValue as string).toContain('123')
  // Version 1 signs with SHA-1, which a host running a modern crypto policy cannot verify.
  expect(attributes.find((c) => c.input.AttributeName === 'SignatureVersion')!.input.AttributeValue).toBe('2')

  const again = await setupEventPublishing(orgId, deps)
  expect(again.webhookSecret).toBe(config.webhookSecret)
})

test('subscribe protocol matches an http PUBLIC_URL', async () => {
  const { calls, deps } = fakeClients(
    {
      CreateConfigurationSetCommand: () => ({}),
      CreateTopicCommand: () => ({ TopicArn: 'arn:aws:sns:eu-west-1:123:ravn-acme' }),
      SetTopicAttributesCommand: () => ({}),
      CreateConfigurationSetEventDestinationCommand: () => ({}),
      SubscribeCommand: () => ({ SubscriptionArn: 'pending confirmation' }),
    },
    'http://localhost:3000',
  )
  await setupEventPublishing(orgId, deps)
  const subscribe = calls.find((c) => c.name === 'SubscribeCommand')!
  expect(subscribe.input.Protocol).toBe('http')
  expect(subscribe.input.Endpoint).toMatch(/^http:\/\/localhost:3000\//)
})

test('already-exists errors from AWS are tolerated', async () => {
  const exists = (name: string) => () => { const e = new Error('exists'); e.name = name; throw e }
  const { deps } = fakeClients({
    CreateConfigurationSetCommand: exists('AlreadyExistsException'),
    CreateTopicCommand: () => ({ TopicArn: 'arn:topic' }),
    SetTopicAttributesCommand: () => ({}),
    CreateConfigurationSetEventDestinationCommand: exists('AlreadyExistsException'),
    SubscribeCommand: () => ({ SubscriptionArn: 'arn:sub' }),
  })
  const config = await setupEventPublishing(orgId, deps)
  expect(config.subscriptionArn).toBe('arn:sub')
})

test('refreshAccount on an org with no configuration creates the row', async () => {
  const { deps } = fakeClients({
    GetAccountCommand: () => ({ ProductionAccessEnabled: false, SendQuota: { Max24HourSend: 200, MaxSendRate: 1, SentLast24Hours: 5 } }),
  })
  expect(await testPrisma.sesConfiguration.findUnique({ where: { organizationId: orgId } })).toBeNull()
  await refreshAccount(orgId, deps)
  const config = await testPrisma.sesConfiguration.findUniqueOrThrow({ where: { organizationId: orgId } })
  expect(config).toMatchObject({ configurationSetName: 'ravn-acme', sandbox: true, quotaMax24h: 200, maxSendRate: 1, quotaSentLast24h: 5 })
  expect(config.webhookSecret).toHaveLength(43)
})

test('refreshAccount stores sandbox flag and quota; sync requeues stuck messages', async () => {
  const { deps } = fakeClients({
    GetAccountCommand: () => ({ ProductionAccessEnabled: false, SendQuota: { Max24HourSend: 200, MaxSendRate: 1, SentLast24Hours: 5 } }),
    GetEmailIdentityCommand: () => ({ VerifiedForSendingStatus: true, DkimAttributes: { Status: 'SUCCESS', Tokens: [] } }),
  })
  await testPrisma.sesConfiguration.create({ data: { organizationId: orgId, configurationSetName: 'ravn-acme', webhookSecret: 's' } })
  await refreshAccount(orgId, deps)
  const config = await testPrisma.sesConfiguration.findUniqueOrThrow({ where: { organizationId: orgId } })
  expect(config).toMatchObject({ sandbox: true, quotaMax24h: 200, maxSendRate: 1, quotaSentLast24h: 5 })

  await testPrisma.sendingIdentity.create({ data: { organizationId: orgId, type: 'email', value: 'a@acme.io' } })
  const stale = new Date(Date.now() - 10 * 60_000)
  const stuck = await testPrisma.message.create({ data: { organizationId: orgId, to: ['a@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state: 'queued', queuedAt: stale, updatedAt: stale } })
  const staleSending = new Date(Date.now() - 20 * 60_000)
  const orphaned = await testPrisma.message.create({ data: { organizationId: orgId, to: ['b@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state: 'sending', queuedAt: staleSending, updatedAt: staleSending } })
  const fresh = await testPrisma.message.create({ data: { organizationId: orgId, to: ['a@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state: 'queued' } })
  const queue = new MemoryQueue()
  await syncOrganization(orgId, deps, queue)
  expect((await testPrisma.sendingIdentity.findFirstOrThrow()).status).toBe('verified')
  expect(queue.take('email.send').map((j) => j.messageId).sort()).toEqual([orphaned.id, stuck.id].sort())
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: orphaned.id } })).state).toBe('queued')
  expect(fresh.id).not.toBe(stuck.id)
})

test('a message that has already been requeued 10 times is failed instead of requeued again', async () => {
  const stale = new Date(Date.now() - 10 * 60_000)
  const exhausted = await testPrisma.message.create({
    data: { organizationId: orgId, to: ['a@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state: 'queued', requeueCount: 10, queuedAt: stale, updatedAt: stale },
  })
  const queue = new MemoryQueue()
  await requeueStuckMessages(orgId, queue)
  expect(queue.take('email.send')).toEqual([])
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: exhausted.id } })
  expect(message.state).toBe('failed')
  expect(message.failedAt).not.toBeNull()
  expect(message.error).toBe('requeue_limit_exceeded')
})
