import { prisma } from '@/lib/db/prisma'
import { variantSubjects } from '@/lib/campaigns/ab-test'
import { stripSetup } from '@/lib/campaigns/audience-targeting'
import { campaignContext, ensureUnsubscribeLink } from '@/lib/campaigns/content'
import { ensurePostalAddress } from '@/lib/campaigns/footer'
import { verifyToken } from '@/lib/crypto/signed-token'
import { renderTemplate } from '@/lib/email/render'
import { publicPage, sandboxedEmail } from '@/lib/html'

export const dynamic = 'force-dynamic'

const gone = () => publicPage('This email is not available', '<p>The link is not valid, or the email is no longer available.</p>', 404)

/** "View in browser": the copy this recipient was sent, rendered the way the send rendered it. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ids = verifyToken('web-version', (await params).token, 2)
  if (!ids) return gone()
  const [campaignId, contactId] = ids
  const recipient = await prisma.campaignRecipient.findFirst({
    where: { campaignId, contactId },
    select: { variant: true, campaign: true, contact: { select: { id: true, email: true, firstName: true, lastName: true, attributes: true } } },
  })
  const campaign = recipient?.campaign
  if (!recipient || !campaign?.html || campaign.state === 'draft') return gone()

  const org = await prisma.organization.findUniqueOrThrow({ where: { id: campaign.organizationId }, select: { postalAddress: true } })
  const subject = variantSubjects(campaign)[recipient.variant] ?? campaign.subject
  const source = ensurePostalAddress(ensureUnsubscribeLink({ subject, html: stripSetup(campaign.html), text: null }), org.postalAddress)
  const contact = { ...recipient.contact, attributes: (recipient.contact.attributes as Record<string, unknown> | null) ?? {}, tags: [] }
  try {
    return sandboxedEmail(renderTemplate(source, campaignContext(contact, { ...campaign, subject }).data).html)
  } catch {
    return gone()
  }
}
