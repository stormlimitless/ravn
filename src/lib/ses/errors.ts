const RETRY_NAMES = new Set(['TooManyRequestsException', 'LimitExceededException', 'SendingPausedException', 'ThrottlingException', 'InternalFailure', 'ServiceUnavailable', 'TimeoutError'])
const RETRY_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EAI_AGAIN', 'EPIPE'])

type AwsLike = { name?: string; code?: string; $metadata?: { httpStatusCode?: number } }

export function classifySesError(err: unknown): 'retry' | 'terminal' {
  const e = (err ?? {}) as AwsLike
  if (e.name && RETRY_NAMES.has(e.name)) return 'retry'
  if (e.code && RETRY_CODES.has(e.code)) return 'retry'
  const status = e.$metadata?.httpStatusCode
  if (status && status >= 500) return 'retry'
  return 'terminal'
}

export function sesErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.name && err.name !== 'Error' ? `${err.name}: ${err.message}` : err.message
  return String(err)
}
