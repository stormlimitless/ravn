import type { Campaign } from '@prisma/client'
import { Button } from '@/components/ui/button'
import { archiveCampaignAction, deleteCampaignAction, unarchiveCampaignAction } from './actions'

export function CampaignLifecycleActions({ campaign }: { campaign: Pick<Campaign, 'id' | 'state' | 'archivedAt'> }) {
  const canArchive = !campaign.archivedAt && (campaign.state === 'draft' || campaign.state === 'sent' || campaign.state === 'cancelled')
  const canDelete = campaign.state === 'draft' || campaign.state === 'cancelled'

  if (!canArchive && !campaign.archivedAt && !canDelete) return null

  return (
    <div className="flex gap-2">
      {campaign.archivedAt ? (
        <form action={unarchiveCampaignAction}>
          <input type="hidden" name="id" value={campaign.id} />
          <Button type="submit" variant="outline">Unarchive</Button>
        </form>
      ) : (
        canArchive && (
          <form action={archiveCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <Button type="submit" variant="outline">Archive</Button>
          </form>
        )
      )}
      {canDelete && (
        <form action={deleteCampaignAction}>
          <input type="hidden" name="id" value={campaign.id} />
          <Button type="submit" variant="outline" className="text-destructive">Delete</Button>
        </form>
      )}
    </div>
  )
}
