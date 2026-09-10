import { createSign, createVerify, generateKeyPairSync } from 'node:crypto'
import { Prisma } from '@prisma/client'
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
    for (const f of ['Subject', 'Token', 'SubscribeURL'] as const) {
      if (f in parsed && typeof parsed[f] !== 'string') return null
    }
    return parsed as SnsMessage
  } catch {
    return null
  }
}

export function isSnsHost(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && CERT_HOST.test(u.hostname)
  } catch {
    return false
  }
}

export function isTrustedCertUrl(url: string): boolean {
  if (!isSnsHost(url)) return false
  return new URL(url).pathname.endsWith('.pem')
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
  if (!isTrustedCertUrl(url)) throw new Error(`Untrusted SNS certificate URL: ${url}`)
  const cached = certCache.get(url)
  if (cached) return cached
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`Failed to fetch SNS certificate: ${res.status}`)
  const pem = await res.text()
  certCache.set(url, pem)
  return pem
}

let certificateFetcherOverride: ((url: string) => Promise<string>) | null = null

export function setCertificateFetcher(fetcher: ((url: string) => Promise<string>) | null) {
  certificateFetcherOverride = fetcher
}

let sha1Probe: boolean | null = null

// RHEL- and Fedora-family hosts disable SHA-1 signatures in the OpenSSL crypto policy, where
// verification returns false rather than throwing: every signature version 1 notification looks
// forged. Probed with a throwaway key, once, and only on the rejection path, so a rejected message
// can say why instead of leaving an operator staring at a 403.
export function sha1SignaturesAvailable(): boolean {
  if (sha1Probe === null) {
    try {
      const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
      const signer = createSign('RSA-SHA1')
      signer.update('probe')
      const signature = signer.sign(privateKey)
      const verifier = createVerify('RSA-SHA1')
      verifier.update('probe')
      sha1Probe = verifier.verify(publicKey, signature)
    } catch {
      sha1Probe = false
    }
  }
  return sha1Probe
}

export const SHA1_UNAVAILABLE =
  'This host refuses SHA-1 signatures, so Amazon SNS signature version 1 cannot be verified. Re-run the Amazon SES setup to move the topic to signature version 2.'

// Distinguishes "we cannot check this signature here" from "this signature is wrong".
export function signatureUnverifiableHere(msg: SnsMessage): boolean {
  return msg.SignatureVersion === '1' && !sha1SignaturesAvailable()
}

export async function verifySnsSignature(
  msg: SnsMessage,
  fetchCert: (url: string) => Promise<string> = certificateFetcherOverride ?? fetchCertificate,
): Promise<boolean> {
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
  const config = await prisma.sesConfiguration.findUnique({
    where: { organizationId },
    select: { snsTopicArn: true },
  })

  if (msg.Type === 'SubscriptionConfirmation') {
    if (!msg.SubscribeURL || !isSnsHost(msg.SubscribeURL)) return { status: 400 }
    if (config?.snsTopicArn && config.snsTopicArn !== msg.TopicArn) return { status: 403 }
    const xml = await deps.fetchText(msg.SubscribeURL)
    const subscriptionArn = xml.match(/<SubscriptionArn>([^<]+)<\/SubscriptionArn>/)?.[1] ?? null
    if (!subscriptionArn) {
      await prisma.sesConfiguration.update({
        where: { organizationId },
        data: { status: 'error', lastError: 'Subscription confirmation returned no SubscriptionArn' },
      })
      return { status: 200 }
    }
    await prisma.sesConfiguration.update({
      where: { organizationId },
      data: { status: 'confirmed', subscriptionArn, snsTopicArn: msg.TopicArn, lastError: null },
    })
    return { status: 200 }
  }

  if (msg.Type === 'UnsubscribeConfirmation') return { status: 200 }

  // A notification must come from the topic this org actually confirmed.
  if (!config?.snsTopicArn || config.snsTopicArn !== msg.TopicArn) return { status: 403 }

  try {
    const raw = await prisma.sesEventRaw.create({
      data: { organizationId, body: msg.Message, snsMessageId: msg.MessageId },
      select: { id: true },
    })
    await deps.queue.enqueue('ses.event', { rawId: raw.id }, { retryLimit: 3 })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { status: 200 }
    throw err
  }
  return { status: 200 }
}
