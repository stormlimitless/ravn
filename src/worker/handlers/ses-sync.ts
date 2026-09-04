import type { Queue } from '@/lib/queue/queue'
import type { SetupDeps } from '@/lib/ses/setup'
import { syncAllOrganizations } from '@/lib/ses/sync'

export async function handleSesSync(deps: SetupDeps, queue: Queue): Promise<void> {
  await syncAllOrganizations(deps, queue)
}
