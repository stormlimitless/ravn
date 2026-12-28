const THUMB_WIDTH = 220
const THUMB_HEIGHT = 140
const SCALE = 0.25

// A cropped, non-interactive miniature of the top of the rendered email — the same trick
// LivePreview uses (sandboxed srcDoc iframe), just scaled down and clipped to a fixed tile size
// instead of rendered full-size, so the templates grid reads like Mailchimp's thumbnail picker.
export function TemplateThumbnail({ html, width = THUMB_WIDTH, height = THUMB_HEIGHT, scale = SCALE }: { html: string | null | undefined; width?: number; height?: number; scale?: number }) {
  if (!html) {
    return (
      <div style={{ width: '100%', maxWidth: width, height }} className="flex items-center justify-center bg-muted text-xs text-muted-foreground">
        No content
      </div>
    )
  }
  return (
    <div style={{ width: '100%', maxWidth: width, height }} className="overflow-hidden bg-white">
      <iframe
        title="Template preview"
        sandbox=""
        srcDoc={html}
        tabIndex={-1}
        className="pointer-events-none origin-top-left"
        style={{ width: width / scale, height: height / scale, transform: `scale(${scale})` }}
      />
    </div>
  )
}
