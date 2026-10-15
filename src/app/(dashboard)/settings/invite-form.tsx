'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { inviteAction } from './actions'

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteAction, {})
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <Input name="email" type="email" placeholder="colleague@example.com" required className="w-64" aria-label="Email address" />
      <Select name="role" defaultValue="member">
        <SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="member">Member</SelectItem>
          <SelectItem value="admin">Admin</SelectItem>
        </SelectContent>
      </Select>
      <Button type="submit" disabled={pending}>Create invite link</Button>
      {state.error && <p className="w-full text-sm text-destructive">{state.error}</p>}
      {state.link && <p className="w-full text-sm">Send this link (valid 7 days): <code className="break-all select-all">{state.link}</code></p>}
    </form>
  )
}
