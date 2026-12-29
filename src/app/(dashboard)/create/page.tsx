import Link from 'next/link'
import { ClipboardList, Filter, LayoutTemplate, List as ListIcon, Mail, MessageSquare, Workflow, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type Creatable = { href: string; title: string; description: string; cta: string; icon: LucideIcon }

/** Mailchimp's Create screen: every starting point in one place, each with one clear action. */
const REACH: Creatable[] = [
  {
    href: '/campaigns/new',
    title: 'Email',
    description: 'A one-off campaign to a list or segment. Design it from a template or block by block.',
    cta: 'Create email',
    icon: Mail,
  },
  {
    href: '/automations/new',
    title: 'Automation',
    description: 'Send on a trigger instead of a date — a welcome series, or a follow-up when someone joins a list.',
    cta: 'Create automation',
    icon: Workflow,
  },
]

const COLLECT: Creatable[] = [
  {
    href: '/forms/new',
    title: 'Signup form',
    description: 'A hosted form for collecting contacts, embeddable on your own site or shown as a popup.',
    cta: 'Create form',
    icon: ClipboardList,
  },
  {
    href: '/surveys/new',
    title: 'Survey',
    description: 'Ask your contacts a few questions and keep the answers against their profile.',
    cta: 'Create survey',
    icon: MessageSquare,
  },
]

const ORGANISE: Creatable[] = [
  {
    href: '/templates/new',
    title: 'Email template',
    description: 'A reusable design, starting from the catalog or from your own HTML.',
    cta: 'Create template',
    icon: LayoutTemplate,
  },
  {
    href: '/segments/new',
    title: 'Segment',
    description: 'A saved rule for who to send to, kept up to date as contacts change.',
    cta: 'Create segment',
    icon: Filter,
  },
  {
    href: '/lists',
    title: 'List',
    description: 'A named group contacts subscribe to and can unsubscribe from.',
    cta: 'Go to lists',
    icon: ListIcon,
  },
]

function Section({ title, items }: { title: string; items: Creatable[] }) {
  return (
    <div>
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ href, title: name, description, cta, icon: Icon }) => (
          <Card key={href} className="flex h-full flex-col">
            <CardHeader className="pb-2">
              <Icon className="mb-1 size-5 text-muted-foreground" />
              <CardTitle>{name}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto pt-2">
              <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{cta}</Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

export default function CreatePage() {
  return (
    <>
      <PageHeader title="Create" description="Everything you can start from, in one place." />
      <div className="space-y-8">
        <Section title="Reach people" items={REACH} />
        <Section title="Collect contacts" items={COLLECT} />
        <Section title="Reusable pieces" items={ORGANISE} />
      </div>
    </>
  )
}
