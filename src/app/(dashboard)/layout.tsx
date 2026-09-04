import { Nav } from '@/components/nav'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { logoutAction } from '../(auth)/actions'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireOrg()
  return (
    <div className="min-h-screen grid grid-cols-[220px_1fr]">
      <aside className="border-r p-4 flex flex-col gap-6">
        <div>
          <div className="font-semibold text-lg">ravn</div>
          <div className="text-xs text-muted-foreground truncate">{org.name}</div>
        </div>
        <Nav />
        <form action={logoutAction} className="mt-auto">
          <div className="text-xs text-muted-foreground truncate mb-2">{user.email}</div>
          <Button variant="outline" size="sm" type="submit" className="w-full">Sign out</Button>
        </form>
      </aside>
      <main className="p-8 max-w-6xl w-full">{children}</main>
    </div>
  )
}
