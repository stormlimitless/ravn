import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

const WINDOW_MS = 60_000

export function defaultLimit(): number {
  const n = Number(process.env.RAVN_RATE_LIMIT_PER_MINUTE)
  return Number.isInteger(n) && n >= 1 ? n : 600
}

export function slidingEstimate(prev: number, current: number, elapsedFraction: number): number {
  return prev * (1 - elapsedFraction) + current
}

async function upsertBuckets(apiKeyId: string, currentStart: Date, prevStart: Date) {
  return prisma.$transaction([
    prisma.rateLimitBucket.upsert({
      where: { apiKeyId_windowStart: { apiKeyId, windowStart: currentStart } },
      update: { count: { increment: 1 } },
      create: { apiKeyId, windowStart: currentStart, count: 1 },
    }),
    prisma.rateLimitBucket.findUnique({ where: { apiKeyId_windowStart: { apiKeyId, windowStart: prevStart } } }),
  ])
}

export async function checkRateLimit(apiKeyId: string, limit = defaultLimit(), now = new Date()): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const currentStart = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS)
  const prevStart = new Date(currentStart.getTime() - WINDOW_MS)
  let current, prev
  try {
    ;[current, prev] = await upsertBuckets(apiKeyId, currentStart, prevStart)
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      ;[current, prev] = await upsertBuckets(apiKeyId, currentStart, prevStart)
    } else {
      throw err
    }
  }
  const elapsed = (now.getTime() - currentStart.getTime()) / WINDOW_MS
  const estimate = slidingEstimate(prev?.count ?? 0, current.count, elapsed)
  const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now.getTime() - currentStart.getTime())) / 1000))
  if (estimate > limit) return { allowed: false, retryAfterSeconds }
  if (Math.random() < 0.01) {
    await prisma.rateLimitBucket.deleteMany({ where: { windowStart: { lt: prevStart } } })
  }
  return { allowed: true, retryAfterSeconds: 0 }
}
