import { Prisma } from '@prisma/client'
import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { executeRun } from '@/lib/automations/runs'
import type { Step } from '@/lib/automations/schemas'

let orgId = ''
let userId = ''
let queue = new MemoryQueue()

const proOnly = { all: [{ kind: 'attribute' as const, path: 'plan', op: 'eq' as const, value: 'pro' }] }

// then -> step 1 (the pro mail) then exit; otherwise -> step 3 (the free mail) then the end.
const steps: Step[] = [
  { type: 'branch', filter: proOnly, then: 1, otherwise: 3 },
  sendStep({ subject: 'Pro path' }),
  { type: 'exit' },
  sendStep({ subject: 'Free path' }),
]

async function seedRun(stepsSnapshot: Step[], email: string, attributes: Prisma.InputJsonObject) {
  const contact = await testPrisma.contact.create({ data: { organizationId: orgId, email, attributes } })
  const automation = await testPrisma.automation.create({
    data: { organizationId: orgId, createdById: userId, name: 'Branchy', triggerType: 'event', triggerEvent: 'signed.up', steps: stepsSnapshot, state: 'active' },
  })
  const run = await testPrisma.automationRun.create({
    data: { organizationId: orgId, automationId: automation.id, contactId: contact.id, stepsSnapshot },
  })
  return { automationId: automation.id, runId: run.id }
}

async function resultOf(runId: string) {
  const after = await testPrisma.automationRun.findUniqueOrThrow({ where: { id: runId } })
  const messages = await testPrisma.message.findMany({ where: { automationRunId: runId }, select: { subject: true } })
  return { subjects: messages.map((m) => m.subject), path: after.path, state: after.state, error: after.error }
}

beforeEach(async () => {
  await resetDatabase()
  const fixture = await createAutomationFixture({ contacts: 0, slug: 'branch' })
  orgId = fixture.orgId
  userId = fixture.userId
  queue = new MemoryQueue()
  setQueue(queue)
})

test('a matching contact takes the then arm and stops at the exit', async () => {
  const { runId } = await seedRun(steps, 'pro@x.io', { plan: 'pro' })
  await executeRun(runId, { queue })
  expect(await resultOf(runId)).toMatchObject({ subjects: ['Pro path'], state: 'completed', path: [1, 2] })
})

test('a non-matching contact takes the otherwise arm', async () => {
  const { runId } = await seedRun(steps, 'free@x.io', { plan: 'free' })
  await executeRun(runId, { queue })
  expect(await resultOf(runId)).toMatchObject({ subjects: ['Free path'], state: 'completed', path: [3, 4] })
})

test('a branch target equal to the step count completes the run without sending', async () => {
  const short: Step[] = [{ type: 'branch', filter: proOnly, then: 2, otherwise: 1 }, sendStep({ subject: 'Only for free' })]
  const { runId } = await seedRun(short, 'p@x.io', { plan: 'pro' })
  await executeRun(runId, { queue })
  expect(await resultOf(runId)).toMatchObject({ subjects: [], state: 'completed' })
})

// The snapshot is what makes an in-flight run immune to edits, so a branch must read its filter from there.
test('editing the automation does not change a run already in flight', async () => {
  const { automationId, runId } = await seedRun(steps, 'pro@x.io', { plan: 'pro' })
  const inverted = [{ ...steps[0], filter: { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'free' }] } }, ...steps.slice(1)]
  await testPrisma.automation.update({ where: { id: automationId }, data: { steps: inverted } })
  await executeRun(runId, { queue })
  expect((await resultOf(runId)).subjects).toEqual(['Pro path'])
})

test('a snapshot whose branch filter does not parse fails the run rather than throwing', async () => {
  const broken = [{ type: 'branch', filter: { all: [{ kind: 'attribute', path: '1bad', op: 'exists' }] }, then: 1, otherwise: 1 }, sendStep()] as unknown as Step[]
  const { runId } = await seedRun(broken, 'x@x.io', {})
  await executeRun(runId, { queue })
  const result = await resultOf(runId)
  expect(result.state).toBe('failed')
  expect(result.error).toContain('invalid_steps_snapshot')
})
