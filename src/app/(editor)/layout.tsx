import { requireOrg } from '@/lib/auth/current-user'

/**
 * The design builder takes the whole viewport the way Mailchimp's does — no sidebar, no page
 * padding — so it lives outside the dashboard shell rather than inside its `max-w-6xl` column.
 * Auth still has to be enforced here: this group does not pass through the dashboard layout.
 */
export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  await requireOrg()
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-muted/40">
      <div className="h-1 w-full shrink-0 bg-brand" />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}
