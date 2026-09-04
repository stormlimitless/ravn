import { expect, test } from 'vitest'
import { classifySesError, sesErrorMessage } from '@/lib/ses/errors'

function awsError(name: string, statusCode?: number) {
  const e = new Error(`${name} happened`)
  e.name = name
  Object.assign(e, { $metadata: { httpStatusCode: statusCode } })
  return e
}

test('classifies retryable errors', () => {
  expect(classifySesError(awsError('TooManyRequestsException', 429))).toBe('retry')
  expect(classifySesError(awsError('LimitExceededException', 400))).toBe('retry')
  expect(classifySesError(awsError('SendingPausedException', 400))).toBe('retry')
  expect(classifySesError(awsError('InternalFailure', 500))).toBe('retry')
  expect(classifySesError(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))).toBe('retry')
})

test('classifies terminal errors', () => {
  expect(classifySesError(awsError('MessageRejected', 400))).toBe('terminal')
  expect(classifySesError(awsError('MailFromDomainNotVerifiedException', 400))).toBe('terminal')
  expect(classifySesError(awsError('AccountSuspendedException', 400))).toBe('terminal')
  expect(classifySesError(awsError('BadRequestException', 400))).toBe('terminal')
  expect(classifySesError(awsError('NotFoundException', 404))).toBe('terminal')
  expect(classifySesError(new Error('anything else'))).toBe('terminal')
})

test('sesErrorMessage includes the name', () => {
  expect(sesErrorMessage(awsError('MessageRejected'))).toBe('MessageRejected: MessageRejected happened')
  expect(sesErrorMessage('boom')).toBe('boom')
})
