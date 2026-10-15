import { prisma } from '@/lib/db/prisma'

/** The three checks `getOverviewStats` already runs; passed in rather than queried twice. */
export type SetupFlags = { awsConnected: boolean; identityVerified: boolean; eventsConfirmed: boolean }

export type GuideTask = {
  id: string
  title: string
  description: string
  /** Where the task is actually carried out. */
  href: string
  cta: string
  done: boolean
}

export type GuideSection = {
  id: string
  title: string
  /** Why this section is being suggested, shown as a chip under the title. */
  reason: string
  tasks: GuideTask[]
}

export const DEFAULT_SECTION = 'basics'

/**
 * Mailchimp's home is a setup guide rather than a dashboard: grouped tasks, each either done or
 * carrying one clear call to action. Everything here is derived from data the app already has, so
 * there is no checklist state to persist and nothing to go stale.
 */
export async function getSetupGuide(organizationId: string, setup: SetupFlags): Promise<GuideSection[]> {
  const [contacts, campaigns, sentCampaigns, automations, forms] = await Promise.all([
    prisma.contact.count({ where: { organizationId } }),
    prisma.campaign.count({ where: { organizationId } }),
    prisma.campaign.count({ where: { organizationId, state: 'sent' } }),
    prisma.automation.count({ where: { organizationId } }),
    prisma.form.count({ where: { organizationId } }),
  ])

  return [
    {
      id: DEFAULT_SECTION,
      title: 'Set up the basics',
      reason: 'Recommended for you',
      tasks: [
        {
          id: 'aws',
          title: 'Connect your AWS account',
          description: 'ravn sends through Amazon SES. Add an access key and region so it can reach your account.',
          href: '/settings',
          cta: 'Add credentials',
          done: setup.awsConnected,
        },
        {
          id: 'identity',
          title: 'Verify a sending domain',
          description: 'SES only sends from an address you have proven you own. Verify a domain or a single address.',
          href: '/ses',
          cta: 'Verify a domain',
          done: setup.identityVerified,
        },
        {
          id: 'events',
          title: 'Turn on event publishing',
          description: 'Without it, opens, clicks, bounces and complaints never reach ravn and every report stays empty.',
          href: '/ses',
          cta: 'Enable events',
          done: setup.eventsConfirmed,
        },
      ],
    },
    {
      id: 'audience',
      title: 'Engage your audience',
      reason: 'Based on your audience',
      tasks: [
        {
          id: 'contacts',
          title: 'Add your contacts',
          description: 'Import a CSV or add people one at a time. Everything else starts from who you can reach.',
          href: '/contacts/import',
          cta: 'Import contacts',
          done: contacts > 0,
        },
        {
          id: 'campaign',
          title: 'Design your first email',
          description: 'Start from a prebuilt template or build it block by block, then preview it before anyone sees it.',
          href: '/campaigns/new',
          cta: 'Create email',
          done: campaigns > 0,
        },
        {
          id: 'send',
          title: 'Send a campaign',
          description: 'Finish the To, From, Subject and Content sections, then send now or schedule it.',
          href: '/campaigns',
          cta: 'Review campaigns',
          done: sentCampaigns > 0,
        },
      ],
    },
    {
      id: 'automate',
      title: 'Automate your funnel',
      reason: 'Once the basics are sending',
      tasks: [
        {
          id: 'form',
          title: 'Publish a signup form',
          description: 'Collect contacts from your own site with a hosted form, an embed or the popup script.',
          href: '/forms/new',
          cta: 'Create form',
          done: forms > 0,
        },
        {
          id: 'automation',
          title: 'Create an automation',
          description: 'Welcome new subscribers, or follow up when someone joins a list, without sending by hand.',
          href: '/automations/new',
          cta: 'Create automation',
          done: automations > 0,
        },
      ],
    },
  ]
}

export const sectionProgress = (section: GuideSection): { done: number; total: number } => ({
  done: section.tasks.filter((t) => t.done).length,
  total: section.tasks.length,
})

export const guideComplete = (sections: GuideSection[]): boolean => sections.every((s) => s.tasks.every((t) => t.done))
