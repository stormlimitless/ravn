import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'

export const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{contact.firstName}}</h1>
    <p>Here is what is new this month.</p>
    <p style="font-size: 12px; color: #666;"><a href="{{unsubscribeUrl}}">Unsubscribe</a></p>
  </body>
</html>`

export async function editorData(organizationId: string) {
  const [lists, templates, identities] = await Promise.all([
    listLists(organizationId),
    prisma.template.findMany({ where: { organizationId }, orderBy: { name: 'asc' }, select: { id: true, name: true, currentVersion: { select: { html: true, text: true } } } }),
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { value: true }, orderBy: { value: 'asc' } }),
  ])
  return {
    lists: lists.map((l) => ({ id: l.id, name: l.name })),
    templates: templates.flatMap((t) => (t.currentVersion ? [{ id: t.id, name: t.name, html: t.currentVersion.html, text: t.currentVersion.text }] : [])),
    identities: identities.map((i) => i.value),
  }
}
