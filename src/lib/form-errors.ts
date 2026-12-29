const MESSAGES: Record<string, string> = {
  double_opt_in_needs_sender: 'Set a default from address under Settings first: confirmation emails are sent from it.',
  invalid_organization: 'Enter a valid organization name, and a postal address without braces or angle brackets.',
  invalid_credentials: 'Enter a valid access key, secret and region. Region must look like eu-west-1.',
  invalid_email: 'Enter a valid email address.',
  invalid_identity: 'Enter a domain or an email address.',
  invalid_tag: 'Enter a tag of at most 64 characters.',
  invalid_list: 'Enter a list name.',
  invalid_contact: 'Check the contact details: names are at most 100 characters.',
  list_not_found: 'That list no longer exists.',
  slug_taken: 'A list with that slug already exists.',
  no_file: 'Choose a CSV file to upload.',
  file_too_large: 'The file is larger than 20 MB.',
  invalid_file: 'The file could not be read as CSV.',
}

export function formErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  // hasOwn, not a plain index: ?error=__proto__ would otherwise resolve to Object.prototype and
  // crash the page that renders this as a React child.
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : code
}
