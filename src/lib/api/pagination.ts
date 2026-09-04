import { ApiRequestError } from './respond'

export function parseLimit(searchParams: URLSearchParams, fallback = 50): number {
  const n = Number(searchParams.get('limit') ?? fallback)
  return Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 1), 100) : fallback
}

export function parseDateParam(searchParams: URLSearchParams, name: string): Date | undefined {
  const raw = searchParams.get(name)
  if (raw === null) return undefined
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    throw new ApiRequestError(400, 'validation_error', `Query parameter ${name} must be an ISO 8601 date.`)
  }
  return date
}

export function cursorPage<T extends { id: string }>(items: T[], limit: number) {
  const page = items.slice(0, limit)
  return { items: page, nextCursor: items.length > limit ? page[page.length - 1].id : null }
}
