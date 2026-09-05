import { authenticateApiKey } from '@/lib/auth/api-keys'
import { hasScope, type ApiScope } from '@/lib/auth/scopes'
import { SendError } from '@/lib/email/send'
import { apiError, ApiRequestError } from './respond'
import { checkRateLimit } from './rate-limit'

export type ApiContext = { organizationId: string; apiKeyId: string }
type Handler = (req: Request, ctx: ApiContext, params: Record<string, string>) => Promise<Response>

export function withApiKey(scope: ApiScope, handler: Handler) {
  return async (req: Request, route?: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      const auth = await authenticateApiKey(req.headers.get('authorization'))
      if (!auth) return apiError(401, 'unauthorized', 'Invalid or missing API key.')
      if (!hasScope(auth.scopes, scope)) return apiError(403, 'forbidden', `This API key does not have the ${scope} scope.`)
      const limit = await checkRateLimit(auth.apiKeyId)
      if (!limit.allowed) return apiError(429, 'rate_limited', 'Too many requests.', undefined, { 'retry-after': String(limit.retryAfterSeconds) })
      return await handler(req, auth, route ? await route.params : {})
    } catch (err) {
      if (err instanceof ApiRequestError) return apiError(err.status, err.code, err.message, err.details)
      if (err instanceof SendError) return apiError(err.status, err.code, err.message, err.details)
      console.error('Unhandled API error', err)
      return apiError(500, 'internal_error', 'Internal server error.')
    }
  }
}
