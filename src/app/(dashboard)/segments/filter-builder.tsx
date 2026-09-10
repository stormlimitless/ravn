'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  const select = 'h-9 rounded-md border bg-background px-2 text-sm'
  const set = (patch: Partial<Condition>) => onChange({ ...value, ...patch } as Condition)
  // With no lists to choose from, a list condition can only be saved against a made-up id that
  // matches nobody and that the empty dropdown gives the user no way to correct. One already
  // saved stays offered so an existing filter still shows what it says.
  const kinds = KINDS.filter((k) => k.kind !== 'list' || lists.length > 0 || value.kind === 'list')

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Condition kind"
        className={select}
        value={value.kind}
        onChange={(e) => onChange(blankCondition(e.target.value as ConditionKind, lists[0]?.id ?? 'placeholder'))}
      >
        {kinds.map((k) => (
          <option key={k.kind} value={k.kind}>{k.label}</option>
        ))}
      </select>

      {value.kind === 'attribute' && (
        <>
          <Input aria-label="Attribute path" className="w-40" value={value.path} onChange={(e) => set({ path: e.target.value })} />
          <select
            aria-label="Attribute operator"
            className={select}
            value={value.op}
            onChange={(e) => onChange(withAttributeOp(value, e.target.value as AttributeOp))}
          >
            {['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'exists', 'not_exists'].map((op) => (
              <option key={op} value={op}>{op}</option>
            ))}
          </select>
          {value.op !== 'exists' && value.op !== 'not_exists' && (
            <Input aria-label="Attribute value" className="w-40" value={value.value ?? ''} onChange={(e) => set({ value: e.target.value })} />
          )}
        </>
      )}

      {value.kind === 'tag' && (
        <>
          <select aria-label="Tag operator" className={select} value={value.op} onChange={(e) => set({ op: e.target.value as typeof value.op })}>
            <option value="has">has</option>
            <option value="not_has">does not have</option>
          </select>
          <Input aria-label="Tag" className="w-40" value={value.value} onChange={(e) => set({ value: e.target.value })} />
        </>
      )}

      {value.kind === 'list' && (
        <>
          <select aria-label="List operator" className={select} value={value.op} onChange={(e) => set({ op: e.target.value as typeof value.op })}>
            <option value="subscribed">subscribed to</option>
            <option value="not_subscribed">not subscribed to</option>
          </select>
          <select aria-label="List" className={select} value={value.listId} onChange={(e) => set({ listId: e.target.value })}>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </>
      )}

      {value.kind === 'status' && (
        <select
          aria-label="Status"
          multiple
          className="rounded-md border bg-background px-2 text-sm"
          value={value.value}
          onChange={(e) => set({ value: Array.from(e.target.selectedOptions, (o) => o.value) as typeof value.value })}
        >
          {['active', 'unsubscribed', 'bounced', 'complained'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      )}

      {value.kind === 'created' && (
        <>
          <select
            aria-label="Created operator"
            className={select}
            value={value.op}
            onChange={(e) => onChange(e.target.value === 'within_days' ? { kind: 'created', op: 'within_days', days: 30 } : { kind: 'created', op: e.target.value as 'before' | 'after', at: new Date().toISOString() })}
          >
            <option value="within_days">in the last</option>
            <option value="before">before</option>
            <option value="after">after</option>
          </select>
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
          <select aria-label="Event operator" className={select} value={value.op} onChange={(e) => set({ op: e.target.value as typeof value.op })}>
            <option value="did">did</option>
            <option value="not_did">did not do</option>
          </select>
          <Input aria-label="Event name" className="w-44" value={value.name} onChange={(e) => set({ name: e.target.value })} />
          <Input aria-label="At least" type="number" className="w-20" value={value.atLeast} onChange={(e) => set({ atLeast: Number(e.target.value) })} />
          <Input aria-label="Within days" type="number" className="w-24" value={value.withinDays ?? ''} onChange={(e) => set({ withinDays: e.target.value === '' ? null : Number(e.target.value) })} />
        </>
      )}

      {value.kind === 'engagement' && (
        <>
          <select aria-label="Engagement operator" className={select} value={`${value.negate ? 'not_' : ''}${value.op}`} onChange={(e) => set({ op: e.target.value.replace('not_', '') as 'opened' | 'clicked', negate: e.target.value.startsWith('not_') })}>
            <option value="opened">opened</option>
            <option value="clicked">clicked</option>
            <option value="not_opened">did not open</option>
            <option value="not_clicked">did not click</option>
          </select>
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
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <select
          aria-label="Match"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={'all' in value ? 'all' : 'any'}
          onChange={(e) => onChange(e.target.value === 'all' ? { all: branches } : { any: branches })}
        >
          <option value="all">Match all of</option>
          <option value="any">Match any of</option>
        </select>
        <Button type="button" variant="outline" size="sm" onClick={addCondition} disabled={full}>Add condition</Button>
        <Button type="button" variant="outline" size="sm" onClick={addGroup} disabled={full || tooDeep}>Add group</Button>
      </div>

      {branches.length === 0 && <p className="text-sm text-muted-foreground">{'all' in value ? 'No conditions: every contact matches.' : 'No conditions: no contact matches.'}</p>}

      <div className="space-y-2">
        {branches.map((branch, index) => (
          <div key={index} className="flex items-start gap-2">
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
