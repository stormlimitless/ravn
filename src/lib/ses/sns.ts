import { createVerify } from 'node:crypto'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'

export type SnsMessage = {
  Type: 'Notification' | 'SubscriptionConfirmation' | 'UnsubscribeConfirmation'
  MessageId: string
  TopicArn: string
  Message: string
  Timestamp: string
  SignatureVersion: string
  Signature: string
  SigningCertURL: string
  Subject?: string
  Token?: string
  SubscribeURL?: string
}

const TYPES = new Set(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation'])
const CERT_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/
const certCache = new Map<string, string>()

export function parseSnsMessage(body: string): SnsMessage | null {
  try {
    const parsed = JSON.parse(body)
    if (!parsed || typeof parsed !== 'object' || !TYPES.has(parsed.Type)) return null
    for (const f of ['MessageId', 'TopicArn', 'Message', 'Timestamp', 'SignatureVersion', 'Signature', 'SigningCertURL']) {
      if (typeof parsed[f] !== 'string') return null
    }
    return parsed as SnsMessage
  } catch {
    return null
  }
}

export function isTrustedCertUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && CERT_HOST.test(u.hostname) && u.pathname.endsWith('.pem')
  } catch {
    return false
  }
}

export function snsCanonicalString(msg: SnsMessage): string {
  const fields =
    msg.Type === 'Notification'
      ? (['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'] as const)
      : (['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'] as const)
  let out = ''
  for (const f of fields) {
    const value = msg[f]
    if (value === undefined) continue
    out += `${f}\n${value}\n`
  }
  return out
}

export async function fetchCertificate(url: string): Promise<string> {
  const cached = certCache.get(url)
  if (cached) return cached
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to fetch SNS certificate: ${res.status}`)
  const pem = await res.text()
  certCache.set(url, pem)
  return pem
}

export async function verifySnsSignature(msg: SnsMessage, fetchCert: (url: string) => Promise<string> = fetchCertificate): Promise<boolean> {
  if (!isTrustedCertUrl(msg.SigningCertURL)) return false
  if (msg.SignatureVersion !== '1' && msg.SignatureVersion !== '2') return false
  try {
    const pem = await fetchCert(msg.SigningCertURL)
    const verifier = createVerify(msg.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1')
    verifier.update(snsCanonicalString(msg), 'utf8')
    return verifier.verify(pem, msg.Signature, 'base64')
  } catch {
    return false
  }
}

export async function handleSnsMessage(
  organizationId: string,
  msg: SnsMessage,
  deps: { queue: Queue; fetchText: (url: string) => Promise<string> },
): Promise<{ status: number }> {
  if (msg.Type === 'SubscriptionConfirmation') {
    if (!msg.SubscribeURL || !isTrustedCertUrl(msg.SubscribeURL.replace(/\?.*$/, '/x.pem'))) return { status: 400 }
    const xml = await deps.fetchText(msg.SubscribeURL)
    const subscriptionArn = xml.match(/<SubscriptionArn>([^<]+)<\/SubscriptionArn>/)?.[1] ?? null
    await prisma.sesConfiguration.update({
      where: { organizationId },
      data: { status: 'confirmed', subscriptionArn, snsTopicArn: msg.TopicArn, lastError: null },
    })
    return { status: 200 }
  }
  if (msg.Type === 'UnsubscribeConfirmation') return { status: 200 }
  const raw = await prisma.sesEventRaw.create({ data: { organizationId, body: msg.Message }, select: { id: true } })
  await deps.queue.enqueue('ses.event', { rawId: raw.id }, { retryLimit: 3 })
  return { status: 200 }
}
