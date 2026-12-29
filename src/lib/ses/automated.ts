// Security gateways (Microsoft Defender, Mimecast, Proofpoint, Barracuda…) fetch every link in a
// message as it arrives. Counting those as engagement inflates click rates and makes contacts who
// never read anything look engaged.

const SCANNER_AGENT = /bot\b|crawler|spider|scanner|headless|phantomjs|python-requests|python-urllib|curl\/|wget\/|go-http-client|okhttp|java\/|libwww|httpclient|barracuda|mimecast|proofpoint|zscaler|forcepoint|symantec|trendmicro|sophos|fortiguard|ironport|safelinks|urldefense/i
// Office's link-preview prefetch announces itself like this on a click; Outlook desktop sends the
// same tokens when a person opens the message, so they only mark clicks.
const OFFICE_PREFETCH = /microsoft office|ms-office/i

// No person clicks a link within seconds of the message landing; a gateway does it every time.
// Opens get no such window: Apple Mail Privacy Protection loads images on delivery for the reader,
// and counting those as automated would make every Apple Mail reader look dormant.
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
  if (event.type === 'open') return false
  if (agent !== null && OFFICE_PREFETCH.test(agent)) return true
  return arrivedAt !== null && event.occurredAt.getTime() - arrivedAt.getTime() < SCANNER_WINDOW_MS
}
