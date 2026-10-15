'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { startImportAction, type FormState } from './actions'

export type Column = { header: string; role: 'skip' | 'email' | 'firstName' | 'lastName' | 'tags' | 'attribute'; attributeKey: string }
const ROLE_LABELS: Record<Column['role'], string> = { skip: 'Skip', email: 'Email', firstName: 'First name', lastName: 'Last name', tags: 'Tags', attribute: 'Attribute' }

export function ImportForm({ importId, columns, lists }: { importId: string; columns: Column[]; lists: Array<{ id: string; name: string }> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(startImportAction, {})
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="importId" value={importId} />
      <Table>
        <TableHeader><TableRow><TableHead>CSV column</TableHead><TableHead>Import as</TableHead><TableHead>Attribute key</TableHead></TableRow></TableHeader>
        <TableBody>
          {columns.map((c) => (
            <TableRow key={c.header}>
              <TableCell><code className="text-xs">{c.header}</code></TableCell>
              <TableCell>
                {/* base-ui needs the value→label map, or the trigger shows the raw role ("firstName"). */}
                <Select name={`map:${c.header}`} defaultValue={c.role} items={ROLE_LABELS}>
                  <SelectTrigger aria-label={`Import ${c.header} as`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ROLE_LABELS) as Column['role'][]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell><Input name={`attr:${c.header}`} defaultValue={c.attributeKey} className="w-48 font-mono text-xs" aria-label={`Attribute key for ${c.header}`} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm space-y-1">
          <span className="block text-muted-foreground">Add imported contacts to list</span>
          <Select name="listId" defaultValue="">
            <SelectTrigger aria-label="Target list"><SelectValue placeholder="No list" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">No list</SelectItem>
              {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Button type="submit" disabled={pending}>Start import</Button>
      </div>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
