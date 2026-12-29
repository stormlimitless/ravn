// Mailboxes no person reads, or that exist to receive complaints. Sending marketing mail to
// them earns spam reports and blocklistings. Departmental ones like info@ or sales@ are often
// read by a person and are deliberately left out.
const ROLE_LOCAL_PARTS = new Set([
  'abuse',
  'admin',
  'do-not-reply',
  'donotreply',
  'hostmaster',
  'mailer-daemon',
  'no-reply',
  'nobody',
  'noreply',
  'postmaster',
  'root',
  'webmaster',
])

// The most common throwaway inbox services. Not exhaustive: the long tail churns too fast for a
// static list to keep up, and these cover most of what shows up in real sign-up lists.
const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '1secmail.com',
  '1secmail.net',
  'burnermail.io',
  'discard.email',
  'dispostable.com',
  'dropmail.me',
  'emailondeck.com',
  'fakeinbox.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'inboxkitten.com',
  'mailcatch.com',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailnesia.com',
  'mintemail.com',
  'moakt.com',
  'mohmal.com',
  'mytemp.email',
  'sharklasers.com',
  'spamgourmet.com',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'tmpmail.net',
  'tmpmail.org',
  'trashmail.com',
  'trashmail.de',
  'trashmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
])

// Explicit misspellings rather than an edit-distance match: mail.com, gmx.com and ymail.com are
// one or two edits away from big providers and are real.
const TYPO_DOMAINS = new Map<string, string>([
  ...typos('gmail.com', ['gamil.com', 'gmai.com', 'gmaill.com', 'gmal.com', 'gmali.com', 'gmial.com', 'gmil.com', 'gmaul.com', 'gnail.com', 'gmail.co', 'gmail.cm', 'gmail.con', 'gmail.om', 'gmail.comm']),
  ...typos('hotmail.com', ['hotmial.com', 'hotmal.com', 'hotmai.com', 'hotmil.com', 'hotmaill.com', 'homail.com', 'hotamil.com', 'hotnail.com', 'hotmail.co', 'hotmail.con']),
  ...typos('yahoo.com', ['yahooo.com', 'yaho.com', 'yahho.com', 'yhoo.com', 'yaoo.com', 'yahoo.con', 'yahoo.cm']),
  ...typos('outlook.com', ['outlok.com', 'outlool.com', 'outloook.com', 'outllook.com', 'otlook.com', 'oulook.com', 'outlook.co', 'outlook.con']),
  ...typos('icloud.com', ['iclod.com', 'icoud.com', 'iclud.com', 'icluod.com', 'iclould.com', 'icloud.co', 'icloud.con']),
])

function typos(domain: string, misspellings: string[]): Array<[string, string]> {
  return misspellings.map((m) => [m, domain])
}

export type AddressIssue = { kind: 'role' } | { kind: 'disposable' } | { kind: 'typo'; suggestion: string }

/** Assumes a syntactically valid address. Returns the first problem found, or null. */
export function addressIssue(email: string): AddressIssue | null {
  const at = email.lastIndexOf('@')
  const local = email.slice(0, at).toLowerCase().split('+')[0]
  const domain = email.slice(at + 1).toLowerCase()
  if (ROLE_LOCAL_PARTS.has(local)) return { kind: 'role' }
  if (isDisposable(domain)) return { kind: 'disposable' }
  const suggestion = TYPO_DOMAINS.get(domain)
  if (suggestion) return { kind: 'typo', suggestion }
  return null
}

function isDisposable(domain: string): boolean {
  for (let d = domain; d.includes('.'); d = d.slice(d.indexOf('.') + 1)) {
    if (DISPOSABLE_DOMAINS.has(d)) return true
  }
  return false
}

export function describeAddressIssue(issue: AddressIssue): string {
  switch (issue.kind) {
    case 'role':
      return 'role address'
    case 'disposable':
      return 'disposable domain'
    case 'typo':
      return `misspelled domain (did you mean ${issue.suggestion}?)`
  }
}
