import { CommandPalette, SearchButton } from '@/components/command-palette'
import { MobileNav } from '@/components/mobile-nav'
import { Nav } from '@/components/nav'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { logoutAction } from '../(auth)/actions'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireOrg()
  const brand = (
    <div className="flex min-w-0 items-center gap-2 px-1">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-foreground">
        {org.name.charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0">
        <div className="font-heading text-sm leading-tight font-semibold">ravn</div>
        <div className="truncate text-xs leading-tight text-muted-foreground">{org.name}</div>
      </div>
    </div>
  )
  const sidebar = (
    <>
      {brand}
      <SearchButton />
      <Nav />
      <form action={logoutAction} className="mt-auto border-t pt-4">
        <div className="mb-2 truncate text-xs text-muted-foreground">{user.email}</div>
        <Button variant="outline" size="sm" type="submit" className="w-full">Sign out</Button>
      </form>
    </>
  )
  return (
    <div className="min-h-screen bg-muted/40">
      {/* Brand hairline across the top of every screen. */}
      <div className="h-1 w-full bg-brand" />
      <MobileNav title={brand}>{sidebar}</MobileNav>
      <CommandPalette />
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto border-r bg-background p-4 lg:flex">{sidebar}</aside>
        <main className="mx-auto w-full max-w-[1800px] min-w-0 p-4 sm:p-6 lg:p-8 2xl:px-12">{children}</main>
      </div>
    </div>
  )
}
