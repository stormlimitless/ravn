import type { Campaign } from '@prisma/client'
import { Trophy } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getVariantStats, isAbTest } from '@/lib/campaigns/ab-test'
import { percent } from '@/lib/campaigns/stats'

export async function AbTestResults({ organizationId, campaign }: { organizationId: string; campaign: Campaign }) {
  if (!isAbTest(campaign)) return null
  const variants = await getVariantStats(organizationId, campaign)
  const metric = campaign.testMetric === 'opens' ? 'open' : 'click'
  const status =
    campaign.testWinner !== null
      ? `Subject ${String.fromCharCode(65 + campaign.testWinner)} won on ${metric} rate and went to the rest of the audience.`
      : campaign.testEndsAt
        ? `The best ${metric} rate at ${campaign.testEndsAt.toLocaleString()} wins and goes to the rest of the audience.`
        : `${campaign.testPercent}% of the audience gets a test subject line; the best ${metric} rate after ${campaign.testHours} hours wins.`
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">A/B test</CardTitle>
        <CardDescription>{status}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Subject line</TableHead>
              <TableHead className="text-right">Sent</TableHead>
              <TableHead className="text-right">Opened</TableHead>
              <TableHead className="text-right">Clicked</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {variants.map((v) => (
              <TableRow key={v.variant}>
                <TableCell className="max-w-md">
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{String.fromCharCode(65 + v.variant)}</span>
                    <span className="truncate">{v.subject}</span>
                    {campaign.testWinner === v.variant && <Trophy className="size-4 shrink-0 text-amber-500" aria-label="Winner" />}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{v.sent}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(v.opened, v.sent)}</TableCell>
                <TableCell className="text-right tabular-nums">{percent(v.clicked, v.sent)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
