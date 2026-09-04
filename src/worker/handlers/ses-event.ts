import { prisma } from '@/lib/db/prisma'
import { applySesEvent, parseSesEvent } from '@/lib/ses/events'

export async function handleSesEvent({ rawId }: { rawId: string }): Promise<void> {
  const raw = await prisma.sesEventRaw.findUnique({ where: { id: rawId } })
  if (!raw || raw.processedAt) return
  const event = parseSesEvent(raw.body)
  if (!event) {
    await prisma.sesEventRaw.update({ where: { id: rawId }, data: { processedAt: new Date(), error: 'unknown_event_type' } })
    return
  }
  try {
    const outcome = await applySesEvent(raw.organizationId, event)
    await prisma.sesEventRaw.update({ where: { id: rawId }, data: { processedAt: new Date(), error: outcome === 'unmatched' ? 'unmatched' : null } })
  } catch (err) {
    await prisma.sesEventRaw.update({ where: { id: rawId }, data: { error: (err instanceof Error ? err.message : String(err)).slice(0, 1000) } })
    throw err
  }
}
