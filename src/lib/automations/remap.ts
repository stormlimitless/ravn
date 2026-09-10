import type { Step } from './schemas'

export type RemapResult = { steps: Step[]; ok: boolean }

function retarget(steps: Step[], move: (target: number) => number): Step[] {
  return steps.map((step) => (step.type === 'branch' ? { ...step, then: move(step.then), otherwise: move(step.otherwise) } : step))
}

function valid(steps: Step[]): boolean {
  return steps.every((step, index) => step.type !== 'branch' || (step.then > index && step.then <= steps.length && step.otherwise > index && step.otherwise <= steps.length))
}

export function remapInsert(steps: Step[], at: number, step: Step): RemapResult {
  const next = [...steps.slice(0, at), step, ...steps.slice(at)]
  const remapped = retarget(next, (t) => (t >= at ? t + 1 : t))
  return { steps: remapped, ok: valid(remapped) }
}

export function remapMove(steps: Step[], from: number, to: number): RemapResult {
  if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) return { steps, ok: false }
  const order = steps.map((_, i) => i)
  order.splice(to, 0, ...order.splice(from, 1))
  // position[old] is where the step that used to sit at `old` now lives. A target equal to steps.length means
  // "the end of the automation" and has no step to follow, so it stays where it is.
  const position = new Map(order.map((old, now) => [old, now]))
  const next = order.map((old) => steps[old])
  const remapped = retarget(next, (t) => (t === steps.length ? t : (position.get(t) ?? t)))
  return { steps: remapped, ok: valid(remapped) }
}

export function remapDelete(steps: Step[], at: number): RemapResult {
  const pointedAt = steps.some((step, index) => step.type === 'branch' && index !== at && (step.then === at || step.otherwise === at))
  if (pointedAt) return { steps, ok: false }
  const next = steps.filter((_, i) => i !== at)
  const remapped = retarget(next, (t) => (t > at ? t - 1 : t))
  return { steps: remapped, ok: valid(remapped) }
}
