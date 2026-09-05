import { prisma } from '@/lib/db/prisma'
import { deliverWebhook, failDelivery, DELIVERY_RETRY_LIMIT } from '@/lib/webhooks/delivery'

export async function handleWebhookDeliver({ deliveryId }: { deliveryId: string }): Promise<void> {
  try {
    await deliverWebhook(deliveryId)
  } catch (err) {
    const row = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, select: { attempts: true } })
    const message = err instanceof Error ? err.message : String(err)
    if (row && row.attempts >= DELIVERY_RETRY_LIMIT) return failDelivery(deliveryId, message)
    throw err
  }
}
