import type { CampaignDesign, ColumnLeaf, DesignBlock } from '@/lib/campaigns/design'

/** What the Optimize panel reports. Every check is something this codebase can actually verify. */
export type DesignCheck = { id: string; severity: 'warn' | 'info'; title: string; detail: string }

function flatten(blocks: DesignBlock[]): Array<DesignBlock | ColumnLeaf> {
  const out: Array<DesignBlock | ColumnLeaf> = []
  for (const block of blocks) {
    out.push(block)
    if (block.type === 'columns') for (const column of block.columns) out.push(...column.blocks)
  }
  return out
}

export function designChecks(design: CampaignDesign, text: string): DesignCheck[] {
  const all = flatten(design.blocks)
  const checks: DesignCheck[] = []

  const images = all.filter((b) => b.type === 'image' || b.type === 'logo')
  const missingAlt = images.filter((b) => (b.type === 'image' || b.type === 'logo') && !b.alt.trim())
  if (missingAlt.length > 0) checks.push({ id: 'alt', severity: 'warn', title: `${missingAlt.length} image${missingAlt.length === 1 ? '' : 's'} without alt text`, detail: 'Inboxes block images by default; alt text is what the reader sees instead.' })

  const emptySources = images.filter((b) => (b.type === 'image' || b.type === 'logo') && !b.assetId && !b.src)
  if (emptySources.length > 0) checks.push({ id: 'placeholder', severity: 'warn', title: `${emptySources.length} image${emptySources.length === 1 ? '' : 's'} still a placeholder`, detail: 'Pick a file or paste a URL, or the email goes out with a grey box.' })

  const hostedAssets = images.filter((b) => (b.type === 'image' || b.type === 'logo') && b.assetId)
  if (hostedAssets.length > 0) checks.push({ id: 'asset-auth', severity: 'info', title: 'Content Studio images need a signed-in viewer', detail: 'The asset URL is org-scoped and authenticated, so recipients may see a broken image. Paste a public URL for a real send.' })

  const emptyLinks = all.filter((b) => (b.type === 'button' && !b.href) || (b.type === 'video' && !b.href) || (b.type === 'survey' && !b.url))
  if (emptyLinks.length > 0) checks.push({ id: 'links', severity: 'warn', title: `${emptyLinks.length} call${emptyLinks.length === 1 ? '' : 's'} to action with no link`, detail: 'A button, video or survey without a destination does nothing when it is clicked.' })

  const hasText = all.some((b) => (b.type === 'heading' || b.type === 'paragraph') && (b.html.trim() !== '' || b.text.trim() !== ''))
  if (images.length > 0 && !hasText) checks.push({ id: 'image-only', severity: 'warn', title: 'Image-only email', detail: 'Image-only emails score badly with spam filters and are unreadable with images off. Add some copy.' })

  if (!text.trim()) checks.push({ id: 'plaintext', severity: 'info', title: 'No plain-text alternative', detail: 'Without one the email goes out as HTML only. Some clients and filters prefer a text part.' })

  const code = all.filter((b) => b.type === 'code')
  if (code.length > 0) checks.push({ id: 'code', severity: 'info', title: `${code.length} custom HTML block${code.length === 1 ? '' : 's'}`, detail: 'ravn does not check hand-written HTML for email-client support. Send yourself a test.' })

  const social = all.filter((b) => b.type === 'social' && b.links.every((l) => !l.href))
  if (social.length > 0) checks.push({ id: 'social', severity: 'warn', title: 'A social block with no links', detail: 'Fill in at least one network, or the block renders as nothing.' })

  if (design.blocks.length === 0) checks.push({ id: 'empty', severity: 'warn', title: 'Nothing in the email yet', detail: 'Drag a block in from the Add panel.' })

  return checks
}
