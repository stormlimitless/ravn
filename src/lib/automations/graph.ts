import type { Step } from './schemas'

export const START_ID = 'start'
export const END_ID = 'end'
export const stepNodeId = (i: number) => `step-${i}`

export type GraphNode = { id: string; depth: number; lane: number }
export type GraphEdge = { id: string; source: string; target: string; label?: string }

const ROW_HEIGHT = 120
const COL_WIDTH = 220

// Steps are already a DAG: a branch step's `then`/`otherwise` are validated (StepsSchema, remap.ts) to
// always point forward, so no cycle detection is needed — a single pass in array order is enough for a
// longest-path depth, and a post-order DFS is enough for a tree-style lane layout.
export function buildGraph(steps: Step[]): { nodes: GraphNode[]; edges: GraphEdge[]; positions: Map<string, { x: number; y: number }> } {
  const targetId = (t: number) => (t >= steps.length ? END_ID : stepNodeId(t))

  const edges: GraphEdge[] = [{ id: 'start-0', source: START_ID, target: steps.length > 0 ? stepNodeId(0) : END_ID }]
  steps.forEach((step, i) => {
    const id = stepNodeId(i)
    if (step.type === 'branch') {
      edges.push({ id: `${id}-then`, source: id, target: targetId(step.then), label: 'Match' })
      edges.push({ id: `${id}-else`, source: id, target: targetId(step.otherwise), label: 'Otherwise' })
    } else if (step.type !== 'exit') {
      edges.push({ id: `${id}-next`, source: id, target: targetId(i + 1) })
    }
  })

  const adjacency = new Map<string, string[]>()
  for (const e of edges) {
    if (!adjacency.has(e.source)) adjacency.set(e.source, [])
    adjacency.get(e.source)!.push(e.target)
  }

  // Longest-path depth: node ids in array order are already a topological order (targets only point
  // forward), so one relaxation pass over [start, step-0..n-1, end] is sufficient.
  const order = [START_ID, ...steps.map((_, i) => stepNodeId(i)), END_ID]
  const depth = new Map<string, number>([[START_ID, 0]])
  for (const id of order) {
    const d = depth.get(id) ?? 0
    for (const target of adjacency.get(id) ?? []) {
      if (d + 1 > (depth.get(target) ?? -1)) depth.set(target, d + 1)
    }
  }
  // A branch's `then`/`otherwise` can both point past a later step (e.g. both arms target "end of
  // automation" once something was appended after the branch, which remapInsert correctly keeps
  // pointing at the true end rather than the newly-inserted step) — that step then has no incoming
  // edge at all and never gets a depth above. Stack any such orphans below every reached node, each
  // on its own row, so they can't collide with a real depth or with each other.
  const base = Math.max(0, ...depth.values())
  order.filter((id) => !depth.has(id)).forEach((id, i) => depth.set(id, base + 1 + i))

  // Lane: a post-order DFS averaging children's lanes, same idea as a simple tree layout. A node
  // reached again through a second parent (a branch merge point) keeps the lane from whichever
  // parent's DFS reached it first — edges just draw diagonally into it, which reads fine at this scale.
  let nextLeafLane = 0
  const lane = new Map<string, number>()
  function assignLane(id: string): number {
    if (lane.has(id)) return lane.get(id)!
    lane.set(id, -1) // guard against re-entrancy while this node's own lane is being computed
    const children = adjacency.get(id) ?? []
    const resolved = children.length === 0 ? nextLeafLane++ : children.reduce((sum, c) => sum + assignLane(c), 0) / children.length
    lane.set(id, resolved)
    return resolved
  }
  assignLane(START_ID)

  const positions = new Map<string, { x: number; y: number }>()
  for (const id of order) positions.set(id, { x: (lane.get(id) ?? 0) * COL_WIDTH, y: (depth.get(id) ?? 0) * ROW_HEIGHT })

  const nodes: GraphNode[] = order.map((id) => ({ id, depth: depth.get(id) ?? 0, lane: lane.get(id) ?? 0 }))
  return { nodes, edges, positions }
}
