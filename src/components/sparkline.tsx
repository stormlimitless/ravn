export const SPARKLINE_WIDTH = 100
export const SPARKLINE_HEIGHT = 30

// Returns the polyline `points` attribute for values in chart order, oldest first. The viewBox is fixed
// and the SVG stretches, so the conversion never needs the rendered size.
export function sparklinePoints(values: number[]): string {
  if (values.length === 0) return ''
  const min = Math.min(...values)
  const span = Math.max(...values) - min
  const stepX = values.length === 1 ? 0 : SPARKLINE_WIDTH / (values.length - 1)
  return values
    .map((value, i) => {
      // A flat series has no span to scale against, so it is drawn down the middle rather than divided by zero.
      const y = span === 0 ? SPARKLINE_HEIGHT / 2 : SPARKLINE_HEIGHT - ((value - min) / span) * SPARKLINE_HEIGHT
      return `${(i * stepX).toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
}

export function Sparkline({ values, label, className }: { values: number[]; label: string; className?: string }) {
  const points = sparklinePoints(values)
  if (!points) return null
  return (
    <svg
      viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={className ?? 'h-12 w-full text-foreground'}
    >
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
