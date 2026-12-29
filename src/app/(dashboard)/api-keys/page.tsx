import { KeyRound } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listApiKeys } from '@/lib/auth/api-keys'
import { CreateKeyDialog } from './create-key-dialog'
import { revokeApiKeyAction } from './actions'

export default async function ApiKeysPage() {
  const { org, role } = await requireOrg()
  const keys = await listApiKeys(org.id)
  const canManage = role !== 'member'
  return (
    <>
      <PageHeader title="API keys" description="Use a key as a bearer token against /api/v1." actions={canManage ? <CreateKeyDialog /> : undefined} />
      {keys.length === 0 ? (
        <EmptyState icon={KeyRound} title="No API keys yet" description="Create a key to send email, record events and manage contacts from your application, or to connect an AI agent over MCP at /api/mcp." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Prefix</TableHead><TableHead>Scopes</TableHead><TableHead>Last used</TableHead><TableHead>Created</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {keys.map((k) => (
              <TableRow key={k.id}>
                <TableCell>{k.name}</TableCell>
                <TableCell><code className="text-xs">{k.prefix}…</code></TableCell>
                <TableCell>{k.scopes.length === 0 ? 'full access (legacy)' : k.scopes.join(', ')}</TableCell>
                <TableCell>{k.lastUsedAt ? k.lastUsedAt.toLocaleString() : 'Never'}</TableCell>
                <TableCell>{k.createdAt.toLocaleDateString()}</TableCell>
                <TableCell className="text-right">
                  {canManage && (
                    <form action={revokeApiKeyAction}><input type="hidden" name="id" value={k.id} /><Button variant="ghost" size="sm" type="submit">Revoke</Button></form>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
