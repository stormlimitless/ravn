import {
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  CreateEmailIdentityCommand,
  DeleteEmailIdentityCommand,
  GetAccountCommand,
  GetEmailIdentityCommand,
  PutEmailIdentityMailFromAttributesCommand,
  type SESv2Client,
} from '@aws-sdk/client-sesv2'
import { CreateTopicCommand, SetTopicAttributesCommand, SubscribeCommand, type SNSClient } from '@aws-sdk/client-sns'
import type { SendingIdentity } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { encrypt } from '@/lib/crypto/aes'
import { randomToken } from '@/lib/crypto/tokens'
import { getAwsClients } from './client'

export type AwsClientsLike = { ses: Pick<SESv2Client, 'send'>; sns: Pick<SNSClient, 'send'>; region: string }
export type SetupDeps = { clients: (organizationId: string) => Promise<AwsClientsLike>; publicUrl: string }

export const defaultSetupDeps: SetupDeps = {
  clients: getAwsClients,
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:3000',
}

const EVENT_TYPES = ['SEND', 'DELIVERY', 'BOUNCE', 'COMPLAINT', 'REJECT', 'OPEN', 'CLICK', 'RENDERING_FAILURE'] as const

function isAlreadyExists(err: unknown): boolean {
  const name = (err as { name?: string })?.name ?? ''
  return name === 'AlreadyExistsException' || name === 'ConfigurationSetAlreadyExistsException' || name === 'EventDestinationAlreadyExistsException'
}

export async function saveAwsCredentials(organizationId: string, input: { accessKeyId: string; secretAccessKey: string; region: string }) {
  const data = { accessKeyId: input.accessKeyId.trim(), secretEncrypted: encrypt(input.secretAccessKey.trim()), region: input.region.trim() }
  await prisma.awsCredential.upsert({ where: { organizationId }, update: data, create: { organizationId, ...data } })
}

export async function clearAwsCredentials(organizationId: string) {
  await prisma.awsCredential.deleteMany({ where: { organizationId } })
}

function mapStatus(verified: boolean | undefined, dkimStatus: string | undefined): SendingIdentity['status'] {
  if (verified) return 'verified'
  if (dkimStatus === 'FAILED') return 'failed'
  return 'pending'
}

export async function addIdentity(organizationId: string, rawValue: string, deps: SetupDeps): Promise<SendingIdentity> {
  const value = rawValue.trim().toLowerCase()
  const type = value.includes('@') ? 'email' : 'domain'
  const { ses } = await deps.clients(organizationId)
  // The identity can already exist in this AWS account/region from an earlier attempt or another
  // environment pointed at the same account; adopt its current status instead of failing.
  let result
  try {
    result = await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: value }))
  } catch (err) {
    if (!isAlreadyExists(err)) throw err
    result = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: value }))
  }
  const count = await prisma.sendingIdentity.count({ where: { organizationId } })
  return prisma.sendingIdentity.create({
    data: {
      organizationId,
      type,
      value,
      status: mapStatus(result.VerifiedForSendingStatus, result.DkimAttributes?.Status),
      dkimTokens: result.DkimAttributes?.Tokens ?? [],
      dkimStatus: result.DkimAttributes?.Status ?? null,
      isDefault: count === 0,
    },
  })
}

export async function refreshIdentity(organizationId: string, identityId: string, deps: SetupDeps): Promise<SendingIdentity> {
  const identity = await prisma.sendingIdentity.findFirstOrThrow({ where: { id: identityId, organizationId } })
  const { ses } = await deps.clients(organizationId)
  try {
    const result = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: identity.value }))
    return prisma.sendingIdentity.update({
      where: { id: identity.id },
      data: {
        status: mapStatus(result.VerifiedForSendingStatus, result.DkimAttributes?.Status),
        dkimTokens: result.DkimAttributes?.Tokens ?? identity.dkimTokens,
        dkimStatus: result.DkimAttributes?.Status ?? null,
        mailFromDomain: result.MailFromAttributes?.MailFromDomain ?? identity.mailFromDomain,
        lastError: null,
      },
    })
  } catch (err) {
    return prisma.sendingIdentity.update({ where: { id: identity.id }, data: { lastError: (err instanceof Error ? err.message : String(err)).slice(0, 500) } })
  }
}

export async function setDefaultIdentity(organizationId: string, identityId: string) {
  await prisma.$transaction([
    prisma.sendingIdentity.updateMany({ where: { organizationId }, data: { isDefault: false } }),
    prisma.sendingIdentity.updateMany({ where: { organizationId, id: identityId }, data: { isDefault: true } }),
  ])
}

export async function removeIdentity(organizationId: string, identityId: string, deps: SetupDeps) {
  const identity = await prisma.sendingIdentity.findFirstOrThrow({ where: { id: identityId, organizationId } })
  const { ses } = await deps.clients(organizationId)
  try {
    await ses.send(new DeleteEmailIdentityCommand({ EmailIdentity: identity.value }))
  } catch (err) {
    if ((err as { name?: string })?.name !== 'NotFoundException') throw err
  }
  await prisma.sendingIdentity.delete({ where: { id: identity.id } })
}

export async function setMailFromDomain(organizationId: string, identityId: string, mailFromDomain: string, deps: SetupDeps) {
  const identity = await prisma.sendingIdentity.findFirstOrThrow({ where: { id: identityId, organizationId } })
  const { ses } = await deps.clients(organizationId)
  await ses.send(new PutEmailIdentityMailFromAttributesCommand({ EmailIdentity: identity.value, MailFromDomain: mailFromDomain.trim().toLowerCase() }))
  await prisma.sendingIdentity.update({ where: { id: identity.id }, data: { mailFromDomain: mailFromDomain.trim().toLowerCase() } })
}

type DnsRecord = { type: 'CNAME' | 'MX' | 'TXT'; name: string; value: string }

export function dnsRecordsFor(identity: Pick<SendingIdentity, 'type' | 'value' | 'dkimTokens' | 'mailFromDomain'>, region: string): DnsRecord[] {
  if (identity.type !== 'domain') return []
  const records: DnsRecord[] = identity.dkimTokens.map((t) => ({ type: 'CNAME', name: `${t}._domainkey.${identity.value}`, value: `${t}.dkim.amazonses.com` }))
  if (identity.mailFromDomain) {
    records.push({ type: 'MX' as const, name: identity.mailFromDomain, value: `10 feedback-smtp.${region}.amazonses.com` })
    records.push({ type: 'TXT' as const, name: identity.mailFromDomain, value: 'v=spf1 include:amazonses.com ~all' })
  }
  return records
}

export async function setupEventPublishing(organizationId: string, deps: SetupDeps) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { slug: true } })
  const existing = await prisma.sesConfiguration.findUnique({ where: { organizationId } })
  const configurationSetName = existing?.configurationSetName ?? `ravn-${org.slug}`
  const webhookSecret = existing?.webhookSecret ?? randomToken()
  const config = existing ?? (await prisma.sesConfiguration.create({ data: { organizationId, configurationSetName, webhookSecret } }))
  const { ses, sns } = await deps.clients(organizationId)

  try {
    try {
      await ses.send(new CreateConfigurationSetCommand({ ConfigurationSetName: configurationSetName }))
    } catch (err) {
      if (!isAlreadyExists(err)) throw err
    }
    const topic = await sns.send(new CreateTopicCommand({ Name: configurationSetName }))
    if (!topic.TopicArn) throw new Error('SNS returned no TopicArn')
    // The webhook only accepts messages from this topic, so the ARN must be stored before SNS can call back.
    await prisma.sesConfiguration.update({ where: { id: config.id }, data: { snsTopicArn: topic.TopicArn } })
    const accountId = topic.TopicArn.split(':')[4]
    const topicPolicy = {
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { Service: 'ses.amazonaws.com' },
          Action: 'SNS:Publish',
          Resource: topic.TopicArn,
          Condition: { StringEquals: { 'AWS:SourceAccount': accountId } },
        },
      ],
    }
    await sns.send(new SetTopicAttributesCommand({ TopicArn: topic.TopicArn, AttributeName: 'Policy', AttributeValue: JSON.stringify(topicPolicy) }))
    // Signature version 1 signs with SHA-1, which OpenSSL refuses on hosts running a modern crypto
    // policy: verification there fails for every notification. Version 2 signs with SHA-256.
    await sns.send(new SetTopicAttributesCommand({ TopicArn: topic.TopicArn, AttributeName: 'SignatureVersion', AttributeValue: '2' }))
    try {
      await ses.send(
        new CreateConfigurationSetEventDestinationCommand({
          ConfigurationSetName: configurationSetName,
          EventDestinationName: 'ravn-sns',
          EventDestination: { Enabled: true, MatchingEventTypes: [...EVENT_TYPES], SnsDestination: { TopicArn: topic.TopicArn } },
        }),
      )
    } catch (err) {
      if (!isAlreadyExists(err)) throw err
    }
    const endpoint = `${deps.publicUrl.replace(/\/$/, '')}/api/ses/events/${organizationId}/${webhookSecret}`
    const protocol = endpoint.startsWith('https://') ? 'https' : 'http'
    const sub = await sns.send(new SubscribeCommand({ TopicArn: topic.TopicArn, Protocol: protocol, Endpoint: endpoint, ReturnSubscriptionArn: true }))
    const confirmed = !!sub.SubscriptionArn && sub.SubscriptionArn.startsWith('arn:')
    return prisma.sesConfiguration.update({
      where: { id: config.id },
      data: { snsTopicArn: topic.TopicArn, subscriptionArn: confirmed ? sub.SubscriptionArn : null, status: confirmed ? 'confirmed' : 'pending', lastError: null },
    })
  } catch (err) {
    return prisma.sesConfiguration.update({ where: { id: config.id }, data: { status: 'error', lastError: (err instanceof Error ? err.message : String(err)).slice(0, 500) } })
  }
}

export async function refreshAccount(organizationId: string, deps: SetupDeps) {
  const { ses } = await deps.clients(organizationId)
  const account = await ses.send(new GetAccountCommand({}))
  const data = {
    sandbox: !account.ProductionAccessEnabled,
    quotaMax24h: account.SendQuota?.Max24HourSend ?? null,
    maxSendRate: account.SendQuota?.MaxSendRate ?? null,
    quotaSentLast24h: account.SendQuota?.SentLast24Hours ?? null,
    syncedAt: new Date(),
  }
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { slug: true } })
  await prisma.sesConfiguration.upsert({
    where: { organizationId },
    update: data,
    create: { organizationId, configurationSetName: `ravn-${org.slug}`, webhookSecret: randomToken(), ...data },
  })
}
