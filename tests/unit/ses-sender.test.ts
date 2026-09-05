import { expect, test } from 'vitest'
import { SendEmailCommand, type SESv2Client } from '@aws-sdk/client-sesv2'
import { createSesV2Sender, formatFrom } from '@/lib/ses/sender'

test('formatFrom quotes display names', () => {
  expect(formatFrom('a@x.io')).toBe('a@x.io')
  expect(formatFrom('a@x.io', 'Acme "Team"')).toBe('"Acme \\"Team\\"" <a@x.io>')
})

test('maps input to SendEmailCommand and returns message id', async () => {
  const sent: SendEmailCommand[] = []
  const client = { send: async (cmd: SendEmailCommand) => { sent.push(cmd); return { MessageId: 'ses-1' } } } as unknown as SESv2Client
  const sender = createSesV2Sender(client)
  const result = await sender.sendEmail({
    from: 'a@x.io', fromName: 'Acme', to: ['b@y.io'], cc: [], bcc: ['c@z.io'], replyTo: 'r@x.io',
    subject: 'S', html: '<p>h</p>', text: 'h', configurationSetName: 'ravn-acme', tags: { ravn_message_id: 'm1' },
  })
  expect(result).toEqual({ messageId: 'ses-1' })
  const input = sent[0].input
  expect(input.FromEmailAddress).toBe('"Acme" <a@x.io>')
  expect(input.Destination).toEqual({ ToAddresses: ['b@y.io'], CcAddresses: [], BccAddresses: ['c@z.io'] })
  expect(input.ReplyToAddresses).toEqual(['r@x.io'])
  expect(input.ConfigurationSetName).toBe('ravn-acme')
  expect(input.EmailTags).toEqual([{ Name: 'ravn_message_id', Value: 'm1' }])
  expect(input.Content?.Simple?.Body?.Html?.Data).toBe('<p>h</p>')
})

test('passes custom headers to SES v2 Simple content', async () => {
  const sent: unknown[] = []
  const client = { send: async (cmd: { input: unknown }) => { sent.push(cmd.input); return { MessageId: 'id-1' } } } as unknown as SESv2Client
  const sender = createSesV2Sender(client)
  await sender.sendEmail({ from: 'a@acme.io', to: ['b@x.io'], cc: [], bcc: [], subject: 's', html: 'h', text: 't', configurationSetName: null, tags: {}, headers: { 'List-Unsubscribe': '<https://x/u/t>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
  const input = sent[0] as { Content: { Simple: { Headers?: Array<{ Name: string; Value: string }> } } }
  expect(input.Content.Simple.Headers).toEqual([{ Name: 'List-Unsubscribe', Value: '<https://x/u/t>' }, { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }])
})
