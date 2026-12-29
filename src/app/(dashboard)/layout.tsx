import { cookies } from 'next/headers'
import { CommandPalette, SearchButton } from '@/components/command-palette'
import { MobileNav } from '@/components/mobile-nav'
import { Nav } from '@/components/nav'
import { AccountMenu } from '@/components/account-menu'
import { SidebarLayout } from '@/components/sidebar'
import { SIDEBAR_COOKIE } from '@/lib/sidebar'
import { requireOrg } from '@/lib/auth/current-user'
import { logoutAction } from '../(auth)/actions'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [{ user, org }, cookieStore] = await Promise.all([requireOrg(), cookies()])
  const brand = (
    <div className="flex min-w-0 items-center gap-2 px-1 group-data-[collapsed=true]/sidebar:px-0">
      <div title={org.name} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-foreground">
        {org.name.charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0 group-data-[collapsed=true]/sidebar:hidden">
        <div className="font-heading text-sm leading-tight font-semibold">ravn</div>
        <div className="truncate text-xs leading-tight text-muted-foreground">{org.name}</div>
      </div>
    </div>
  )
  const sidebar = (
    <>
      <SearchButton />
      <Nav />
      <div className="mt-auto w-full border-t pt-3">
        <AccountMenu name={user.name} email={user.email} signOut={logoutAction} />
      </div>
    </>
  )
  return (
    <div className="min-h-screen bg-muted/40">
      {/* Brand hairline across the top of every screen. */}
      <div className="h-1 w-full bg-brand" />
      <MobileNav title={brand}>
        {brand}
        {sidebar}
      </MobileNav>
      <CommandPalette />
      <SidebarLayout initialCollapsed={cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed'} brand={brand} sidebar={sidebar}>
        <main className="mx-auto w-full max-w-[1800px] min-w-0 p-4 sm:p-6 lg:p-8 2xl:px-12">{children}</main>
      </SidebarLayout>
    </div>
  )
}
