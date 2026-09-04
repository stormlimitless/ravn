import type { EnqueueOptions, JobName, JobPayloads, Queue } from './queue'

export class MemoryQueue implements Queue {
  jobs: Array<{ name: JobName; data: unknown; options?: EnqueueOptions }> = []

  async enqueue<N extends JobName>(name: N, data: JobPayloads[N], options?: EnqueueOptions) {
    this.jobs.push({ name, data, options })
  }

  take<N extends JobName>(name: N): JobPayloads[N][] {
    const taken = this.jobs.filter((j) => j.name === name).map((j) => j.data as JobPayloads[N])
    this.jobs = this.jobs.filter((j) => j.name !== name)
    return taken
  }
}
