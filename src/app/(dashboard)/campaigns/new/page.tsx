import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { List } from 'lucide-react'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { createDraftAction } from '../actions'

/**
 * Mailchimp's "Create an email": one name, then the designer. Everything else — who it goes to,
 * who it is from, the subject, when it sends — is the setup checklist's job on the campaign page,
 * so this step does not ask for any of it. A list is the exception: the column is a foreign key,
 * so a draft cannot exist without one.
 */
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { org } = await requireOrg()
  const [lists, params] = await Promise.all([listLists(org.id), searchParams])
  const error = Array.isArray(params.error) ? params.error[0] : params.error

  return (
    <>
      <PageHeader title="Create an email" description="Name it, design it, then finish the setup steps." />
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {lists.length === 0 ? (
        <EmptyState
          icon={List}
          title="Create a list first."
          action={<Link href="/lists" className={buttonVariants({ variant: 'outline' })}>Go to lists</Link>}
        />
      ) : (
        <Card className="max-w-xl">
          <CardContent>
            <form action={createDraftAction} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="name">Internal email name</Label>
                <Input id="name" name="name" required autoFocus placeholder="September newsletter" maxLength={200} />
                <p className="text-xs text-muted-foreground">Only you see this. The subject line comes later.</p>
              </div>
              {lists.length === 1 ? (
                <input type="hidden" name="listId" value={lists[0].id} />
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="listId">Audience</Label>
                  <Select name="listId" defaultValue={lists[0].id} items={Object.fromEntries(lists.map((l) => [l.id, l.name]))}>
                    <SelectTrigger id="listId" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">You can narrow this with a segment or tag on the next screen.</p>
                </div>
              )}
              <Button type="submit">Create email</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </>
  )
}
