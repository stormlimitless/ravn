import { prisma } from '@/lib/db/prisma'
import { randomBytes } from 'node:crypto'
import { sha256 } from '@/lib/crypto/tokens'

const PREFIX = 'ravn_live_'
const DISPLAY_PREFIX_LENGTH = PREFIX.length + 8

export type ApiKeyContext = { apiKeyId: string; organizationId: string }

export function generateApiKey() {
  const token = `${PREFIX}${randomBytes(30).toString('base64url')}`
  return { token, hash: sha256(token), prefix: token.slice(0, DISPLAY_PREFIX_LENGTH) }
}

export async function createApiKey(organizationId: string, name: string) {
  const { token, hash, prefix } = generateApiKey()
  const key = await prisma.apiKey.create({ data: { organizationId, name, prefix, keyHash: hash }, select: { id: true } })
  return { id: key.id, token, prefix }
}

export async function authenticateApiKey(authorization: string | null): Promise<ApiKeyContext | null> {
  const token = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token || !token.startsWith(PREFIX)) return null
  const key = await prisma.apiKey.findUnique({ where: { keyHash: sha256(token) }, select: { id: true, organizationId: true, revokedAt: true } })
  if (!key || key.revokedAt) return null
  await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
  return { apiKeyId: key.id, organizationId: key.organizationId }
}

export async function revokeApiKey(organizationId: string, id: string) {
  await prisma.apiKey.updateMany({ where: { id, organizationId, revokedAt: null }, data: { revokedAt: new Date() } })
}

export async function listApiKeys(organizationId: string) {
  return prisma.apiKey.findMany({
    where: { organizationId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, prefix: true, lastUsedAt: true, createdAt: true },
  })
}
