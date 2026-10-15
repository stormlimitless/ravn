import { requireOrg } from '@/lib/auth/current-user'
import { getAsset } from '@/lib/content/assets'
import { readAssetFile } from '@/lib/content/storage'

const notFound = () => new Response('Not found', { status: 404 })

// `params` is a promise in this version of Next.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { org } = await requireOrg()
  const { id } = await params
  // Org-scoped before a single byte is read: getAsset filters on organizationId, so another
  // tenant's id behaves exactly like one that does not exist.
  const asset = await getAsset(org.id, id)
  if (!asset) return notFound()
  const bytes = await readAssetFile(asset.id)
  // The row exists but the file does not — an interrupted upload. Still a 404 to the browser.
  if (!bytes) return notFound()
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': asset.mimeType,
      'Content-Length': String(bytes.length),
      // Ids are immutable and a rename never touches the bytes, so this caches hard. Private,
      // because the response is tenant-scoped and must not be held by a shared cache.
      'Cache-Control': 'private, max-age=31536000, immutable',
      // SVG uploads are allowed, and an SVG served from our own origin can carry script. Sandbox
      // it and stop content sniffing so a mislabelled upload cannot become an HTML page.
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
