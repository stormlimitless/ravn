// Security gateways (Microsoft Defender, Mimecast, Proofpoint, Barracuda…) fetch every link and
// image in a message as it arrives. Counting those as engagement inflates open and click rates
// and puts contacts who never read anything into "opened recently" segments.

const SCANNER_AGENT = /bot\b|crawler|spider|scanner|headless|phantomjs|python-requests|python-urllib|curl\/|wget\/|go-http-client|okhttp|java\/|libwww|httpclient|barracuda|mimecast|proofpoint|zscaler|forcepoint|symantec|trendmicro|sophos|fortiguard|cisco|ironport|microsoft office|ms-office|safelinks|urldefense/i

// No person opens a message and clicks within seconds of it landing; a scanner does it every time.
export const SCANNER_WINDOW_MS = 10_000

type Engagement = { type: string; occurredAt: Date; payload: unknown }

function userAgentOf(payload: unknown): string | null {
  const raw = payload as { open?: { userAgent?: unknown }; click?: { userAgent?: unknown } } | null
  const agent = raw?.click?.userAgent ?? raw?.open?.userAgent
  return typeof agent === 'string' ? agent : null
}

export function isAutomatedEngagement(event: Engagement, arrivedAt: Date | null): boolean {
  if (event.type !== 'open' && event.type !== 'click') return false
  const agent = userAgentOf(event.payload)
  if (agent !== null && (agent.trim() === '' || SCANNER_AGENT.test(agent))) return true
  return arrivedAt !== null && event.occurredAt.getTime() - arrivedAt.getTime() < SCANNER_WINDOW_MS
}
