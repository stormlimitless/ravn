import { executeRun, type RunDeps } from '@/lib/automations/runs'

export async function handleAutomationStep({ runId }: { runId: string }, deps: RunDeps): Promise<void> {
  await executeRun(runId, deps)
}
