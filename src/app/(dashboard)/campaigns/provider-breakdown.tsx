import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getProviderStats } from '@/lib/campaigns/inbox-providers'
import { percent } from '@/lib/campaigns/stats'

export async function ProviderBreakdown({ organizationId, campaignId }: { organizationId: string; campaignId: string }) {
  const providers = await getProviderStats(organizationId, campaignId)
  if (providers.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By inbox provider</CardTitle>
        <CardDescription>Grouped by the recipient&apos;s domain. Company domains hosted by Google or Microsoft count as Other.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Provider</TableHead>
              <TableHead className="text-right">Sent</TableHead>
              <TableHead className="text-right">Delivered</TableHead>
              <TableHead className="text-right">Opened</TableHead>
              <TableHead className="text-right">Clicked</TableHead>
              <TableHead className="text-right">Bounced</TableHead>
              <TableHead className="text-right">Complaints</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {providers.map((p) => (
              <TableRow key={p.provider}>
                <TableCell>{p.provider}</TableCell>
                <TableCell className="text-right tabular-nums">{p.sent}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(p.delivered, p.sent)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(p.opened, p.sent)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(p.clicked, p.sent)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(p.bounced, p.sent)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(p.complained, p.sent)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
