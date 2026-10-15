const MESSAGES: Record<string, string> = {
  invalid_organization: 'Enter a valid organization name.',
  invalid_credentials: 'Enter a valid access key, secret and region. Region must look like eu-west-1.',
  invalid_email: 'Enter a valid email address.',
  invalid_identity: 'Enter a domain or an email address.',
  invalid_tag: 'Enter a tag of at most 64 characters.',
  invalid_list: 'Enter a list name.',
  list_not_found: 'That list no longer exists.',
  slug_taken: 'A list with that slug already exists.',
  no_file: 'Choose a CSV file to upload.',
  file_too_large: 'The file is larger than 20 MB.',
  invalid_file: 'The file could not be read as CSV.',
}

export function formErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  return MESSAGES[code] ?? code
}
