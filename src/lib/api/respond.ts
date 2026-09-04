import type { z } from 'zod'

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message)
  }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(data, { status, headers })
}

export function apiError(status: number, code: string, message: string, details?: unknown, headers: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message, ...(details === undefined ? {} : { details }) } }, { status, headers })
}

export async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await req.text()
  let raw: unknown
  if (text.trim() === '') {
    raw = {}
  } else {
    try {
      raw = JSON.parse(text)
    } catch {
      throw new ApiRequestError(400, 'validation_error', 'Request body must be valid JSON.')
    }
  }
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw new ApiRequestError(400, 'validation_error', 'Request body is invalid.', result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })))
  }
  return result.data
}
