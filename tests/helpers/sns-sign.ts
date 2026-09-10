import { createSign, generateKeyPairSync } from 'node:crypto'
import { snsCanonicalString, type SnsMessage } from '@/lib/ses/sns'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
export const publicPem = publicKey.export({ type: 'spki', format: 'pem' }) as string

// Defaults to version 2 because that is what ravn asks SNS for, and because signing with SHA-1
// throws outright on a host whose crypto policy disallows it.
export function signed(partial: Partial<SnsMessage>, version = '2'): SnsMessage {
  const msg: SnsMessage = {
    Type: 'Notification',
    MessageId: 'id-1',
    TopicArn: 'arn:aws:sns:eu-west-1:123:ravn',
    Message: '{"eventType":"Delivery"}',
    Timestamp: '2026-09-04T10:00:00.000Z',
    SignatureVersion: version,
    Signature: '',
    SigningCertURL: 'https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-abc.pem',
    ...partial,
  }
  const signer = createSign(version === '1' ? 'RSA-SHA1' : 'RSA-SHA256')
  signer.update(snsCanonicalString(msg), 'utf8')
  msg.Signature = signer.sign(privateKey, 'base64')
  return msg
}
