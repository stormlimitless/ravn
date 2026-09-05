import type { WebhookEndpoint, WebhookEndpointState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import { randomToken } from '@/lib/crypto/tokens'
import type { WebhookEndpointInput } from './schemas'

export const SECRET_PREFIX = 'whsec_'

export class WebhookError extends Error {
  constructor(readonly code: 'not_found' | 'endpoint_disabled' | 'invalid_state', message: string) {
    super(message)
    this.name = 'WebhookError'
  }
}

function newSecret(): string {
  return `${SECRET_PREFIX}${randomToken(24)}`
}

async function ownedOrThrow(organizationId: string, id: string): Promise<WebhookEndpoint> {
  const endpoint = await prisma.webhookEndpoint.findFirst({ where: { id, organizationId } })
  if (!endpoint) throw new WebhookError('not_found', 'Webhook endpoint not found.')
  return endpoint
}

export async function createEndpoint(organizationId: string, input: WebhookEndpointInput): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  const secret = newSecret()
  const endpoint = await prisma.webhookEndpoint.create({
    data: { organizationId, url: input.url, description: input.description, events: input.events, secret },
  })
  return { endpoint, secret }
}

export async function updateEndpoint(organizationId: string, id: string, input: WebhookEndpointInput): Promise<WebhookEndpoint> {
  await ownedOrThrow(organizationId, id)
  return prisma.webhookEndpoint.update({ where: { id }, data: { url: input.url, description: input.description, events: input.events } })
}

export async function rotateSecret(organizationId: string, id: string): Promise<string> {
  await ownedOrThrow(organizationId, id)
  const secret = newSecret()
  await prisma.webhookEndpoint.update({ where: { id }, data: { secret } })
  return secret
}

export async function setEndpointState(organizationId: string, id: string, state: WebhookEndpointState): Promise<WebhookEndpoint> {
  await ownedOrThrow(organizationId, id)
  const cleared = state === 'active' ? { failureCount: 0, lastError: null, disabledAt: null } : { disabledAt: new Date() }
  return prisma.webhookEndpoint.update({ where: { id }, data: { state, ...cleared } })
}

export async function deleteEndpoint(organizationId: string, id: string): Promise<void> {
  await ownedOrThrow(organizationId, id)
  await prisma.webhookEndpoint.delete({ where: { id } })
}

export async function getEndpoint(organizationId: string, id: string): Promise<WebhookEndpoint | null> {
  return prisma.webhookEndpoint.findFirst({ where: { id, organizationId } })
}

export async function listEndpoints(organizationId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.webhookEndpoint.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as WebhookEndpoint[], nextCursor: null }
  }
  const rows = await prisma.webhookEndpoint.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}
