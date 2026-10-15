import { Nav } from '@/components/nav'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { logoutAction } from '../(auth)/actions'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireOrg()
  return (
    <div className="min-h-screen grid grid-cols-[240px_1fr] bg-muted/40">
      <aside className="h-screen sticky top-0 border-r bg-background p-4 flex flex-col gap-6">
        <div className="flex items-center gap-2 px-1">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground text-sm font-bold">
            {org.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight">ravn</div>
            <div className="text-xs text-muted-foreground truncate leading-tight">{org.name}</div>
          </div>
        </div>
        <Nav />
        <form action={logoutAction} className="mt-auto border-t pt-4">
          <div className="text-xs text-muted-foreground truncate mb-2">{user.email}</div>
          <Button variant="outline" size="sm" type="submit" className="w-full">Sign out</Button>
        </form>
      </aside>
      <main className="p-8 max-w-6xl w-full">{children}</main>
    </div>
  )
}
