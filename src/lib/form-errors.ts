const MESSAGES: Record<string, string> = {
  invalid_organization: 'Enter a valid organization name.',
  invalid_credentials: 'Enter a valid access key, secret and region. Region must look like eu-west-1.',
  invalid_email: 'Enter a valid email address.',
  invalid_identity: 'Enter a domain or an email address.',
}

export function formErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  return MESSAGES[code] ?? code
}
