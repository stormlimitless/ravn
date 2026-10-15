import { requireOrg } from '@/lib/auth/current-user'

/**
 * The design builder takes the whole viewport the way Mailchimp's does — no sidebar, no page
 * padding — so it lives outside the dashboard shell rather than inside its `max-w-6xl` column.
 * Auth still has to be enforced here: this group does not pass through the dashboard layout.
 */
export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  await requireOrg()
  return <div className="h-dvh overflow-hidden bg-muted/40">{children}</div>
}
