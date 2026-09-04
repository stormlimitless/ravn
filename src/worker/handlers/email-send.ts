import { prisma } from '@/lib/db/prisma'
import { findSuppressed } from '@/lib/email/suppression'
import type { SesSender } from '@/lib/ses/sender'
import { classifySesError, sesErrorMessage } from '@/lib/ses/errors'

export type SendDeps = {
  getSender: (organizationId: string) => Promise<{ sender: SesSender; configurationSetName: string | null }>
}

export async function handleEmailSend({ messageId }: { messageId: string }, deps: SendDeps): Promise<void> {
  const claimed = await prisma.message.updateMany({ where: { id: messageId, state: 'queued' }, data: { state: 'sending' } })
  if (claimed.count === 0) return
  const message = await prisma.message.findUniqueOrThrow({ where: { id: messageId } })

  const suppressed = await findSuppressed(message.organizationId, [...message.to, ...message.cc, ...message.bcc])
  if (suppressed.length > 0) {
    await prisma.message.update({ where: { id: messageId }, data: { state: 'failed', failedAt: new Date(), error: 'recipient_suppressed' } })
    return
  }

  try {
    const { sender, configurationSetName } = await deps.getSender(message.organizationId)
    const { messageId: sesMessageId } = await sender.sendEmail({
      from: message.from,
      fromName: message.fromName,
      to: message.to,
      cc: message.cc,
      bcc: message.bcc,
      replyTo: message.replyTo,
      subject: message.subject,
      html: message.html,
      text: message.text,
      configurationSetName,
      tags: { ravn_message_id: message.id },
    })
    await prisma.message.update({ where: { id: messageId }, data: { state: 'sent', sentAt: new Date(), sesMessageId } })
  } catch (err) {
    if (classifySesError(err) === 'retry') {
      await prisma.message.update({ where: { id: messageId }, data: { state: 'queued' } })
      throw err
    }
    await prisma.message.update({ where: { id: messageId }, data: { state: 'failed', failedAt: new Date(), error: sesErrorMessage(err).slice(0, 1000) } })
  }
}
