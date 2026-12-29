'use client'

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { MAX_FILTER_CONDITIONS, MAX_FILTER_DEPTH, type Condition, type Filter, type Node } from '@/lib/segments/schemas'

export type ConditionKind = Condition['kind']

const KINDS: Array<{ kind: ConditionKind; label: string }> = [
  { kind: 'attribute', label: 'Attribute' },
  { kind: 'tag', label: 'Tag' },
  { kind: 'list', label: 'List' },
  { kind: 'status', label: 'Status' },
  { kind: 'created', label: 'Created' },
  { kind: 'event', label: 'Event' },
  { kind: 'engagement', label: 'Engagement' },
]

export function blankCondition(kind: ConditionKind, firstListId = 'placeholder'): Condition {
  switch (kind) {
    case 'attribute':
      return { kind: 'attribute', path: 'plan', op: 'eq', value: '' }
    case 'tag':
      return { kind: 'tag', op: 'has', value: 'vip' }
    case 'list':
      return { kind: 'list', op: 'subscribed', listId: firstListId }
    case 'status':
      return { kind: 'status', value: ['active'] }
    case 'created':
      return { kind: 'created', op: 'within_days', days: 30 }
    case 'event':
      return { kind: 'event', op: 'did', name: 'order.placed', withinDays: 30, atLeast: 1 }
    default:
      return { kind: 'engagement', op: 'opened', negate: false, withinDays: 30 }
  }
}

type AttributeCondition = Extract<Condition, { kind: 'attribute' }>
export type AttributeOp = AttributeCondition['op']

// Rebuilt rather than patched: an existence operator must carry no value at all, and the input that
// would clear a leftover one is hidden for exactly those operators, so patching strands the user
// with a condition that will not validate and cannot be corrected.
export function withAttributeOp(condition: AttributeCondition, op: AttributeOp): Condition {
  if (op === 'exists' || op === 'not_exists') return { kind: 'attribute', path: condition.path, op }
  return { kind: 'attribute', path: condition.path, op, value: condition.value ?? '' }
}

function isGroup(node: Node): node is Filter {
  return 'all' in node || 'any' in node
}

function branchesOf(group: Filter): Node[] {
  return 'all' in group ? group.all : group.any
}

function withBranches(group: Filter, branches: Node[]): Filter {
  return 'all' in group ? { all: branches } : { any: branches }
}

export function countConditions(node: Node): number {
  return isGroup(node) ? branchesOf(node).reduce((n, child) => n + countConditions(child), 0) : 1
}

type RowProps = { value: Condition; onChange: (c: Condition) => void; lists: Array<{ id: string; name: string }> }

function ConditionRow({ value, onChange, lists }: RowProps) {
  const uid = useId()
  const set = (patch: Partial<Condition>) => onChange({ ...value, ...patch } as Condition)
  // With no lists to choose from, a list condition can only be saved against a made-up id that
  // matches nobody and that the empty dropdown gives the user no way to correct. One already
  // saved stays offered so an existing filter still shows what it says.
  const kinds = KINDS.filter((k) => k.kind !== 'list' || lists.length > 0 || value.kind === 'list')

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 p-2">
      <Select value={value.kind} onValueChange={(v) => onChange(blankCondition(v as ConditionKind, lists[0]?.id ?? 'placeholder'))}>
        <SelectTrigger aria-label="Condition kind"><SelectValue /></SelectTrigger>
        <SelectContent>
          {kinds.map((k) => <SelectItem key={k.kind} value={k.kind}>{k.label}</SelectItem>)}
        </SelectContent>
      </Select>

      {value.kind === 'attribute' && (
        <>
          <Input aria-label="Attribute path" className="w-40" value={value.path} onChange={(e) => set({ path: e.target.value })} />
          <Select value={value.op} onValueChange={(v) => onChange(withAttributeOp(value, v as AttributeOp))}>
            <SelectTrigger aria-label="Attribute operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'exists', 'not_exists'].map((op) => (
                <SelectItem key={op} value={op}>{op}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {value.op !== 'exists' && value.op !== 'not_exists' && (
            <Input aria-label="Attribute value" className="w-40" value={value.value ?? ''} onChange={(e) => set({ value: e.target.value })} />
          )}
        </>
      )}

      {value.kind === 'tag' && (
        <>
          <Select value={value.op} onValueChange={(v) => set({ op: v as typeof value.op })}>
            <SelectTrigger aria-label="Tag operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="has">has</SelectItem>
              <SelectItem value="not_has">does not have</SelectItem>
            </SelectContent>
          </Select>
          <Input aria-label="Tag" className="w-40" value={value.value} onChange={(e) => set({ value: e.target.value })} />
        </>
      )}

      {value.kind === 'list' && (
        <>
          <Select value={value.op} onValueChange={(v) => set({ op: v as typeof value.op })}>
            <SelectTrigger aria-label="List operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="subscribed">subscribed to</SelectItem>
              <SelectItem value="not_subscribed">not subscribed to</SelectItem>
            </SelectContent>
          </Select>
          <Select value={value.listId} onValueChange={(v) => set({ listId: v ?? '' })}>
            <SelectTrigger aria-label="List"><SelectValue /></SelectTrigger>
            <SelectContent>
              {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </>
      )}

      {value.kind === 'status' && (
        <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Status">
          {(['active', 'unsubscribed', 'bounced', 'complained', 'inactive'] as const).map((s) => {
            const checked = value.value.includes(s)
            return (
              <div key={s} className="flex items-center gap-1.5">
                <Checkbox
                  id={`${uid}-status-${s}`}
                  checked={checked}
                  onCheckedChange={(c) => set({ value: (c ? [...value.value, s] : value.value.filter((v) => v !== s)) as typeof value.value })}
                />
                <Label htmlFor={`${uid}-status-${s}`} className="font-normal">{s}</Label>
              </div>
            )
          })}
        </div>
      )}

      {value.kind === 'created' && (
        <>
          <Select
            value={value.op}
            onValueChange={(v) => onChange(v === 'within_days' ? { kind: 'created', op: 'within_days', days: 30 } : { kind: 'created', op: v as 'before' | 'after', at: new Date().toISOString() })}
          >
            <SelectTrigger aria-label="Created operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="within_days">in the last</SelectItem>
              <SelectItem value="before">before</SelectItem>
              <SelectItem value="after">after</SelectItem>
            </SelectContent>
          </Select>
          {value.op === 'within_days' ? (
            <Input aria-label="Days" type="number" className="w-24" value={value.days} onChange={(e) => set({ days: Number(e.target.value) })} />
          ) : (
            // A date input reports an empty value while it is being cleared or retyped, and
            // new Date('').toISOString() throws, which would take the whole builder down.
            <Input
              aria-label="Date"
              type="date"
              className="w-40"
              value={value.at.slice(0, 10)}
              onChange={(e) => {
                const at = new Date(e.target.value)
                if (!Number.isNaN(at.getTime())) set({ at: at.toISOString() })
              }}
            />
          )}
        </>
      )}

      {value.kind === 'event' && (
        <>
          <Select value={value.op} onValueChange={(v) => set({ op: v as typeof value.op })}>
            <SelectTrigger aria-label="Event operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="did">did</SelectItem>
              <SelectItem value="not_did">did not do</SelectItem>
            </SelectContent>
          </Select>
          <Input aria-label="Event name" className="w-44" value={value.name} onChange={(e) => set({ name: e.target.value })} />
          <Input aria-label="At least" type="number" className="w-20" value={value.atLeast} onChange={(e) => set({ atLeast: Number(e.target.value) })} />
          <Input aria-label="Within days" type="number" className="w-24" value={value.withinDays ?? ''} onChange={(e) => set({ withinDays: e.target.value === '' ? null : Number(e.target.value) })} />
        </>
      )}

      {value.kind === 'engagement' && (
        <>
          <Select value={`${value.negate ? 'not_' : ''}${value.op}`} onValueChange={(v) => set({ op: (v ?? '').replace('not_', '') as 'opened' | 'clicked', negate: (v ?? '').startsWith('not_') })}>
            <SelectTrigger aria-label="Engagement operator"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="opened">opened</SelectItem>
              <SelectItem value="clicked">clicked</SelectItem>
              <SelectItem value="not_opened">did not open</SelectItem>
              <SelectItem value="not_clicked">did not click</SelectItem>
            </SelectContent>
          </Select>
          <Input aria-label="Within days" type="number" className="w-24" value={value.withinDays} onChange={(e) => set({ withinDays: Number(e.target.value) })} />
        </>
      )}
    </div>
  )
}

type GroupProps = { value: Filter; onChange: (f: Filter) => void; lists: Array<{ id: string; name: string }>; depth: number; total: number }

function FilterGroup({ value, onChange, lists, depth, total }: GroupProps) {
  const branches = branchesOf(value)
  const setBranch = (index: number, node: Node) => onChange(withBranches(value, branches.map((b, i) => (i === index ? node : b))))
  const removeBranch = (index: number) => onChange(withBranches(value, branches.filter((_, i) => i !== index)))
  const addCondition = () => onChange(withBranches(value, [...branches, blankCondition('tag', lists[0]?.id ?? 'placeholder')]))
  const addGroup = () => onChange(withBranches(value, [...branches, { all: [] }]))
  const full = total >= MAX_FILTER_CONDITIONS
  const tooDeep = depth >= MAX_FILTER_DEPTH

  return (
    <div className={cn('space-y-2 rounded-md border p-3', depth > 1 && 'border-l-2 border-l-primary/40')}>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={'all' in value ? 'all' : 'any'} onValueChange={(v) => onChange(v === 'all' ? { all: branches } : { any: branches })}>
          <SelectTrigger aria-label="Match"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Match all of</SelectItem>
            <SelectItem value="any">Match any of</SelectItem>
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={addCondition} disabled={full}>Add condition</Button>
        <Button type="button" variant="outline" size="sm" onClick={addGroup} disabled={full || tooDeep}>Add group</Button>
      </div>

      {branches.length === 0 && <p className="text-sm text-muted-foreground">{'all' in value ? 'No conditions: every contact matches.' : 'No conditions: no contact matches.'}</p>}

      <div className="space-y-2">
        {branches.map((branch, index) => (
          <div key={index} className={cn('flex items-start gap-2', isGroup(branch) && 'ml-4')}>
            <div className="flex-1">
              {isGroup(branch) ? (
                <FilterGroup value={branch} onChange={(g) => setBranch(index, g)} lists={lists} depth={depth + 1} total={total} />
              ) : (
                <ConditionRow value={branch} onChange={(c) => setBranch(index, c)} lists={lists} />
              )}
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => removeBranch(index)} aria-label="Remove condition">Remove</Button>
          </div>
        ))}
      </div>
    </div>
  )
}

export function FilterBuilder({ value, onChange, lists }: { value: Filter; onChange: (f: Filter) => void; lists: Array<{ id: string; name: string }> }) {
  const total = countConditions(value)
  return (
    <div className="space-y-2">
      <FilterGroup value={value} onChange={onChange} lists={lists} depth={1} total={total} />
      <p className="text-xs text-muted-foreground">{total} of {MAX_FILTER_CONDITIONS} conditions, up to {MAX_FILTER_DEPTH} levels deep.</p>
    </div>
  )
}
