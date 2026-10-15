import { requireOrg } from '@/lib/auth/current-user'
import { AssetError, createAsset } from '@/lib/content/assets'

type Uploaded = { id: string; name: string; url: string }
type Failed = { name: string; reason: string }

const REASONS: Record<AssetError['code'], string> = {
  not_found: 'That file could not be found.',
  too_large: 'Larger than the 10 MB limit.',
  unsupported_type: 'That file type is not supported.',
  empty: 'That file is empty.',
  name_taken: 'A file with that name already exists.',
}

export async function POST(req: Request) {
  const { org, user } = await requireOrg()
  const form = await req.formData().catch(() => null)
  const files = (form?.getAll('files') ?? []).filter((v): v is File => v instanceof File)
  if (files.length === 0) return Response.json({ uploaded: [], failed: [] }, { status: 400 })

  const uploaded: Uploaded[] = []
  const failed: Failed[] = []
  // Sequential and individually caught: picking one unsupported file out of a drag-and-drop of
  // twenty must not cost the user the other nineteen.
  for (const file of files) {
    try {
      const asset = await createAsset(org.id, user.id, { name: file.name, mimeType: file.type, bytes: Buffer.from(await file.arrayBuffer()) })
      uploaded.push({ id: asset.id, name: asset.name, url: `/api/assets/${asset.id}` })
    } catch (err) {
      if (!(err instanceof AssetError)) throw err
      failed.push({ name: file.name, reason: REASONS[err.code] })
    }
  }
  return Response.json({ uploaded, failed })
}
