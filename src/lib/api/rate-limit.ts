import { prisma } from '@/lib/db/prisma'

const WINDOW_MS = 60_000

export function defaultLimit(): number {
  return Number(process.env.RAVN_RATE_LIMIT_PER_MINUTE ?? 600)
}

export function slidingEstimate(prev: number, current: number, elapsedFraction: number): number {
  return prev * (1 - elapsedFraction) + current
}

export async function checkRateLimit(apiKeyId: string, limit = defaultLimit(), now = new Date()): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const currentStart = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS)
  const prevStart = new Date(currentStart.getTime() - WINDOW_MS)
  const [current, prev] = await prisma.$transaction([
    prisma.rateLimitBucket.upsert({
      where: { apiKeyId_windowStart: { apiKeyId, windowStart: currentStart } },
      update: { count: { increment: 1 } },
      create: { apiKeyId, windowStart: currentStart, count: 1 },
    }),
    prisma.rateLimitBucket.findUnique({ where: { apiKeyId_windowStart: { apiKeyId, windowStart: prevStart } } }),
  ])
  const elapsed = (now.getTime() - currentStart.getTime()) / WINDOW_MS
  const estimate = slidingEstimate(prev?.count ?? 0, current.count, elapsed)
  const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now.getTime() - currentStart.getTime())) / 1000))
  if (estimate > limit) return { allowed: false, retryAfterSeconds }
  if (Math.random() < 0.01) {
    await prisma.rateLimitBucket.deleteMany({ where: { windowStart: { lt: prevStart } } })
  }
  return { allowed: true, retryAfterSeconds: 0 }
}
