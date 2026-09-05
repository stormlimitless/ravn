import { SendEmailCommand, type SESv2Client } from '@aws-sdk/client-sesv2'

export type SesSendInput = {
  from: string
  fromName?: string | null
  to: string[]
  cc: string[]
  bcc: string[]
  replyTo?: string | null
  subject: string
  html: string
  text: string
  configurationSetName: string | null
  tags: Record<string, string>
  headers?: Record<string, string>
}

export interface SesSender {
  sendEmail(input: SesSendInput): Promise<{ messageId: string }>
}

export function formatFrom(address: string, name?: string | null): string {
  if (!name) return address
  return `"${name.replace(/["\\]/g, (c) => `\\${c}`)}" <${address}>`
}

export function createSesV2Sender(client: SESv2Client): SesSender {
  return {
    async sendEmail(input) {
      const result = await client.send(
        new SendEmailCommand({
          FromEmailAddress: formatFrom(input.from, input.fromName),
          Destination: { ToAddresses: input.to, CcAddresses: input.cc, BccAddresses: input.bcc },
          ReplyToAddresses: input.replyTo ? [input.replyTo] : undefined,
          ConfigurationSetName: input.configurationSetName ?? undefined,
          EmailTags: Object.entries(input.tags).map(([Name, Value]) => ({ Name, Value })),
          Content: {
            Simple: {
              Subject: { Data: input.subject, Charset: 'UTF-8' },
              Body: { Html: { Data: input.html, Charset: 'UTF-8' }, Text: { Data: input.text, Charset: 'UTF-8' } },
              Headers: input.headers ? Object.entries(input.headers).map(([Name, Value]) => ({ Name, Value })) : undefined,
            },
          },
        }),
      )
      if (!result.MessageId) throw new Error('SES returned no MessageId')
      return { messageId: result.MessageId }
    },
  }
}
