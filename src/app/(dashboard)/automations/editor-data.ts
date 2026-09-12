import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'
import { getSegment, listSegments } from '@/lib/segments/segments'

export const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{contact.firstName}}</h1>
    <p>Thanks for joining us.</p>
  </body>
</html>`

// selectedSegmentId is guaranteed a place in the list. Without it, an automation whose trigger segment
// falls outside the page would render a select with nothing matching, and saving would post an empty
// segmentId: the automation quietly loses the trigger it was built around.
export async function editorData(organizationId: string, selectedSegmentId?: string | null) {
  const [lists, segments, templates, identities, org] = await Promise.all([
    listLists(organizationId),
    listSegments(organizationId, { limit: 100 }),
    prisma.template.findMany({ where: { organizationId }, orderBy: { name: 'asc' }, select: { id: true, name: true, currentVersion: { select: { html: true, text: true } } } }),
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { value: true }, orderBy: { value: 'asc' } }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultFrom: true } }),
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
    defaultFrom: org.defaultFrom ?? '',
  }
}
