import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'
import { listTags } from '@/lib/contacts/tags'
import { getSegment, listSegments } from '@/lib/segments/segments'

export const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{contact.firstName}}</h1>
    <p>Here is what is new this month.</p>
    <p style="font-size: 12px; color: #666;"><a href="{{unsubscribeUrl}}">Unsubscribe</a></p>
  </body>
</html>`

// selectedSegmentId is guaranteed a place in the list. Without it, a campaign whose segment falls
// outside the page would render a select with nothing matching, and saving would post an empty
// segmentId: the campaign quietly loses its segment and sends to the whole list.
export async function editorData(organizationId: string, selectedSegmentId?: string | null) {
  const [lists, segments, templates, identities] = await Promise.all([
    listLists(organizationId),
    listSegments(organizationId, { limit: 100 }),
    prisma.template.findMany({ where: { organizationId }, orderBy: { name: 'asc' }, select: { id: true, name: true, currentVersion: { select: { html: true, text: true } } } }),
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { value: true }, orderBy: { value: 'asc' } }),
  ])
  const segmentOptions = segments.items.map((s) => ({ id: s.id, name: s.name }))
  if (selectedSegmentId && !segmentOptions.some((s) => s.id === selectedSegmentId)) {
    const selected = await getSegment(organizationId, selectedSegmentId)
    if (selected) segmentOptions.push({ id: selected.id, name: selected.name })
  }
  return {
    lists: lists.map((l) => ({ id: l.id, name: l.name })),
    segments: segmentOptions,
    templates: templates.flatMap((t) => (t.currentVersion ? [{ id: t.id, name: t.name, html: t.currentVersion.html, text: t.currentVersion.text }] : [])),
    identities: identities.map((i) => i.value),
  }
}

export type SetupOption = { id: string; name: string }
export type SetupData = {
  lists: Array<SetupOption & { subscribed: number }>
  tags: Array<{ name: string; count: number }>
  segments: SetupOption[]
  senderAddresses: string[]
  senderDomains: string[]
}

// Everything the sectioned checklist offers in its selects. Tags and segments are fetched once for
// both the "Send to" and the "Do not send to" dropdowns, which draw from the same two groups.
export async function setupData(organizationId: string, selectedSegmentIds: Array<string | null>): Promise<SetupData> {
  const [lists, tags, segments, identities] = await Promise.all([
    listLists(organizationId),
    listTags(organizationId),
    listSegments(organizationId, { limit: 100 }),
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { type: true, value: true }, orderBy: { value: 'asc' } }),
  ])
  const segmentOptions = segments.items.map((s) => ({ id: s.id, name: s.name }))
  for (const id of selectedSegmentIds) {
    if (!id || segmentOptions.some((s) => s.id === id)) continue
    const selected = await getSegment(organizationId, id)
    if (selected) segmentOptions.push({ id: selected.id, name: selected.name })
  }
  return {
    lists: lists.map((l) => ({ id: l.id, name: l.name, subscribed: l.subscribed })),
    tags,
    segments: segmentOptions,
    senderAddresses: identities.flatMap((i) => (i.type === 'email' ? [i.value] : [])),
    senderDomains: identities.flatMap((i) => (i.type === 'domain' ? [i.value] : [])),
  }
}
