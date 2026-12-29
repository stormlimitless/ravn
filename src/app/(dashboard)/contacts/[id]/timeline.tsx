import Link from 'next/link'
import { format, formatDistanceToNow } from 'date-fns'
import { Activity, AlertTriangle, BellOff, Eye, ListMinus, ListPlus, Mail, MousePointerClick, UserPlus, Workflow, type LucideIcon } from 'lucide-react'
import { JsonDetails } from '@/components/json-details'
import { StateBadge } from '@/components/state-badge'
import type { TimelineItem } from '@/lib/contacts/timeline'
import { cn } from '@/lib/utils'

const SOURCES: Record<string, string> = { import: 'a CSV import', api: 'the API', manual: 'an admin', form: 'a signup form' }

const TONE = {
  neutral: 'bg-muted text-muted-foreground',
  good: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  info: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  bad: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
}

function hasProperties(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.keys(value).length > 0
}

function MessageLink({ message }: { message: { id: string; subject: string } }) {
  return <Link href={`/messages/${message.id}`} className="font-medium text-foreground hover:underline">{message.subject}</Link>
}

function describe(item: TimelineItem): { icon: LucideIcon; tone: keyof typeof TONE; body: React.ReactNode } {
  switch (item.kind) {
    case 'created':
      return { icon: UserPlus, tone: 'neutral', body: <>Added by {SOURCES[item.source] ?? item.source}</> }
    case 'subscribed':
      return { icon: ListPlus, tone: 'good', body: <>Subscribed to <Link href={`/lists/${item.list.slug}`} className="font-medium text-foreground hover:underline">{item.list.name}</Link></> }
    case 'unsubscribed':
      return { icon: ListMinus, tone: 'neutral', body: <>Left <Link href={`/lists/${item.list.slug}`} className="font-medium text-foreground hover:underline">{item.list.name}</Link></> }
    case 'sent':
      return {
        icon: Mail,
        tone: 'neutral',
        body: (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Sent <MessageLink message={item.message} /></span>
            <StateBadge value={item.message.state} />
            {item.campaignId && <Link href={`/campaigns/${item.campaignId}`} className="text-xs hover:underline">Campaign</Link>}
          </span>
        ),
      }
    case 'opened':
      return { icon: Eye, tone: 'info', body: <>Opened <MessageLink message={item.message} /></> }
    case 'clicked':
      return {
        icon: MousePointerClick,
        tone: 'good',
        body: (
          <>
            Clicked {item.link ? <a href={item.link} target="_blank" rel="noreferrer" className="break-all text-foreground underline decoration-muted-foreground/50 underline-offset-2">{item.link}</a> : 'a link'} in <MessageLink message={item.message} />
          </>
        ),
      }
    case 'bounced':
      return { icon: AlertTriangle, tone: 'bad', body: <><MessageLink message={item.message} /> bounced</> }
    case 'complained':
      return { icon: AlertTriangle, tone: 'bad', body: <>Marked <MessageLink message={item.message} /> as spam</> }
    case 'unsubscribe':
      return { icon: BellOff, tone: 'neutral', body: <>Unsubscribed from <MessageLink message={item.message} /></> }
    case 'event':
      return {
        icon: Activity,
        tone: 'info',
        body: (
          <span className="space-y-1">
            <span className="block">Event <code className="rounded bg-muted px-1 text-xs text-foreground">{item.name}</code></span>
            {hasProperties(item.properties) && <JsonDetails value={item.properties} />}
          </span>
        ),
      }
    case 'automation':
      return { icon: Workflow, tone: 'info', body: <>Entered the automation <Link href={`/automations/${item.automation.id}`} className="font-medium text-foreground hover:underline">{item.automation.name}</Link></> }
  }
}

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative">
      {items.map((item, i) => {
        const { icon: Icon, tone, body } = describe(item)
        return (
          <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
            {i < items.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[15px] w-px bg-border" />}
            <span className={cn('relative flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card', TONE[tone])}>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-1.5 text-sm text-muted-foreground">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">{body}</div>
                <time dateTime={item.at.toISOString()} title={format(item.at, 'MMM d, yyyy, h:mm a')} className="shrink-0 text-xs whitespace-nowrap">
                  {formatDistanceToNow(item.at, { addSuffix: true })}
                </time>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
