import { executeRun, type JobAttempt, type RunDeps } from '@/lib/automations/runs'

export async function handleAutomationStep({ runId }: { runId: string }, deps: RunDeps, attempt?: JobAttempt): Promise<void> {
  await executeRun(runId, deps, attempt)
}
