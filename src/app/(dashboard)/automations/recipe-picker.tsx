import Link from 'next/link'
import { CalendarCheck, HeartHandshake, type LucideIcon, Plus, Sparkles } from 'lucide-react'
import { RECIPES } from './recipes'

const ICONS: Record<string, LucideIcon> = { welcome: Sparkles, 'follow-up': CalendarCheck, 'win-back': HeartHandshake }

export function RecipePicker({ blank = true }: { blank?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {RECIPES.map((r) => {
        const Icon = ICONS[r.id] ?? Sparkles
        return (
          <Link key={r.id} href={`/automations/new?recipe=${r.id}`} className="group rounded-lg border bg-background p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/40">
            <span className="mb-3 flex size-9 items-center justify-center rounded-md bg-brand/10 text-brand"><Icon className="size-4" /></span>
            <p className="font-medium">{r.name}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{r.description}</p>
          </Link>
        )
      })}
      {blank && (
        <Link href="/automations/new?recipe=blank" className="flex flex-col justify-center rounded-lg border border-dashed p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/40">
          <span className="mb-3 flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground"><Plus className="size-4" /></span>
          <p className="font-medium">Start from scratch</p>
          <p className="mt-0.5 text-sm text-muted-foreground">Pick a trigger and add your own steps.</p>
        </Link>
      )}
    </div>
  )
}
