import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getLinkClicks } from '@/lib/campaigns/link-clicks'

export async function LinkClicksCard({ organizationId, campaignId }: { organizationId: string; campaignId: string }) {
  const links = await getLinkClicks(organizationId, campaignId)
  if (links.length === 0) return null
  const top = links[0].people
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Links clicked</CardTitle>
        <CardDescription>People who clicked each link, and how many clicks that was. Clicks by link scanners are left out.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Link</TableHead>
              <TableHead className="w-1/4">People</TableHead>
              <TableHead className="text-right">Clicks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {links.map((l) => (
              <TableRow key={l.url}>
                <TableCell className="max-w-0 min-w-48">
                  {l.label ? (
                    <span className="text-muted-foreground">{l.label}</span>
                  ) : (
                    <a href={l.url} target="_blank" rel="noreferrer" className="block truncate underline-offset-4 hover:underline" title={l.url}>{l.url}</a>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(l.people / top) * 100}%` }} /></div>
                    <span className="w-8 text-right tabular-nums">{l.people}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.clicks}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
