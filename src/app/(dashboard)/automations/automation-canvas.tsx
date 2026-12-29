'use client'

import { useEffect, useMemo } from 'react'
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Clock, GitBranch, ListMinus, ListPlus, LogOut, Mail, Play, Webhook, type LucideIcon } from 'lucide-react'
import { buildGraph, END_ID, START_ID, stepNodeId } from '@/lib/automations/graph'
import type { Step, Trigger } from '@/lib/automations/schemas'
import { triggerSummary } from './trigger-text'
import { countConditions } from '../segments/filter-builder'

export const STEP_ICONS: Record<Step['type'], LucideIcon> = { wait: Clock, send: Mail, branch: GitBranch, exit: LogOut, add_to_list: ListPlus, remove_from_list: ListMinus, webhook: Webhook }
export const STEP_LABELS: Record<Step['type'], string> = { wait: 'Wait', send: 'Send email', branch: 'Branch', exit: 'Exit', add_to_list: 'Add to list', remove_from_list: 'Remove from list', webhook: 'Webhook' }

function formatWait(seconds: number): string {
  if (seconds % 86_400 === 0) return `${seconds / 86_400}d`
  if (seconds % 3600 === 0) return `${seconds / 3600}h`
  return `${Math.round(seconds / 60)}m`
}

function webhookHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return '(no URL)'
  }
}

function stepLabel(step: Step, lists: Map<string, string>): string {
  switch (step.type) {
    case 'send':
      return step.subject || '(no subject)'
    case 'wait':
      return `Wait ${formatWait(step.seconds)}`
    case 'branch':
      return `${countConditions(step.filter)} condition${countConditions(step.filter) === 1 ? '' : 's'}`
    case 'exit':
      return 'Ends the run'
    case 'add_to_list':
    case 'remove_from_list':
      return lists.get(step.listId) ?? '(no list)'
    case 'webhook':
      return webhookHost(step.url)
  }
}

function NodeLabel({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-0.5 text-left">
      <Icon className="size-4 shrink-0" />
      <div className="min-w-0">
        <div className="text-xs font-medium leading-tight">{title}</div>
        {subtitle && <div className="truncate text-[11px] leading-tight text-muted-foreground max-w-36">{subtitle}</div>}
      </div>
    </div>
  )
}

// fitView only fits once, on mount — it does not refit as steps are added or removed, so the camera
// would otherwise stay locked on whatever graph existed at first render. Needs ReactFlowProvider to
// reach useReactFlow from inside the <ReactFlow> tree.
function FitOnChange({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) {
  const { fitView } = useReactFlow()
  useEffect(() => {
    const frame = requestAnimationFrame(() => fitView({ padding: 0.2, duration: 200 }))
    return () => cancelAnimationFrame(frame)
  }, [nodes, edges, fitView])
  return null
}

export function AutomationCanvas({ trigger, steps, lists, segments }: { trigger: Trigger; steps: Step[]; lists: Array<{ id: string; name: string }>; segments: Array<{ id: string; name: string }> }) {
  const { nodes, edges } = useMemo(() => {
    const graph = buildGraph(steps)
    const names = { lists: new Map(lists.map((l) => [l.id, l.name])), segments: new Map(segments.map((s) => [s.id, s.name])) }

    const rfNodes: Node[] = graph.nodes.map((n) => {
      const position = { x: n.lane * 220, y: n.depth * 120 }
      if (n.id === START_ID) {
        return { id: n.id, position, data: { label: <NodeLabel icon={Play} title="Start" subtitle={triggerSummary(trigger, names)} /> }, className: '!rounded-full !border-primary' }
      }
      if (n.id === END_ID) {
        return { id: n.id, position, data: { label: <NodeLabel icon={LogOut} title="End" /> }, className: '!rounded-full' }
      }
      const index = Number(n.id.replace('step-', ''))
      const step = steps[index]
      return { id: n.id, position, data: { label: <NodeLabel icon={STEP_ICONS[step.type]} title={`${index + 1}. ${STEP_LABELS[step.type]}`} subtitle={stepLabel(step, names.lists)} /> } }
    })

    const rfEdges: Edge[] = graph.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
      animated: false,
      style: e.label === 'Otherwise' ? { strokeDasharray: '4 3' } : undefined,
    }))

    return { nodes: rfNodes, edges: rfEdges }
  }, [trigger, steps, lists, segments])

  const onNodeClick = (_: unknown, node: Node) => {
    if (node.id === START_ID || node.id === END_ID) return
    document.getElementById(node.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  // Grows with the flow, so a long sequence fits at a zoom where its labels can still be read.
  const height = Math.min(640, Math.max(320, Math.max(0, ...nodes.map((n) => n.position.y)) * 0.8 + 160))

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" style={{ height }}>
      <ReactFlowProvider>
        <ReactFlow style={{ width: '100%', height: '100%' }} nodes={nodes} edges={edges} nodesDraggable={false} nodesConnectable={false} onNodeClick={onNodeClick} fitView proOptions={{ hideAttribution: true }}>
          <Background />
          <Controls showInteractive={false} />
          <FitOnChange nodes={nodes} edges={edges} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  )
}

export { stepNodeId }
