import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'

export const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{contact.firstName}}</h1>
    <p>Thanks for joining us.</p>
  </body>
</html>`

export async function editorData(organizationId: string) {
  const [lists, templates, identities, org] = await Promise.all([
    listLists(organizationId),
    prisma.template.findMany({ where: { organizationId }, orderBy: { name: 'asc' }, select: { id: true, name: true, currentVersion: { select: { html: true, text: true } } } }),
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { value: true }, orderBy: { value: 'asc' } }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultFrom: true } }),
  ])
  return {
    lists: lists.map((l) => ({ id: l.id, name: l.name })),
    templates: templates.flatMap((t) => (t.currentVersion ? [{ id: t.id, name: t.name, html: t.currentVersion.html, text: t.currentVersion.text }] : [])),
    identities: identities.map((i) => i.value),
    defaultFrom: org.defaultFrom ?? '',
  }
}
