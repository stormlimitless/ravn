import { runImport } from '@/lib/contacts/csv-import'

export async function handleContactsImport({ importId }: { importId: string }): Promise<void> {
  await runImport(importId)
}
