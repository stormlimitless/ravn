import { createCampaignFixture } from './campaign'
import type { SendStep, WaitStep } from '@/lib/automations/schemas'

export function sendStep(overrides: Partial<SendStep> = {}): SendStep {
  return { type: 'send', subject: 'Hi {{contact.firstName}}', from: 'news@acme.io', html: '<p>Hi {{contact.firstName}} {{event.properties.total}}</p>', ...overrides }
}

export function waitStep(seconds = 60): WaitStep {
  return { type: 'wait', seconds }
}

export async function createAutomationFixture(opts: { contacts?: number; slug?: string } = {}) {
  return createCampaignFixture(opts)
}
