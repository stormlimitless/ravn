import { requireOrg } from '@/lib/auth/current-user'
import { createImport, MAX_IMPORT_BYTES } from '@/lib/contacts/csv-import'

// A 303 makes the browser follow with GET; a route handler's redirect() would keep the POST.
const seeOther = (req: Request, path: string) => Response.redirect(new URL(path, req.url), 303)

export async function POST(req: Request) {
  const { org, user } = await requireOrg()
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || file.size === 0) return seeOther(req, '/contacts/import?error=no_file')
  if (file.size > MAX_IMPORT_BYTES) return seeOther(req, '/contacts/import?error=file_too_large')
  const row = await createImport(org.id, user.id, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) })
  return seeOther(req, `/contacts/import/${row.id}`)
}
