import { afterEach, expect, test } from 'vitest'
import { StepsSchema } from '@/lib/automations/schemas'
import { ALLOW_PRIVATE_ENV } from '@/lib/webhooks/url-guard'

const webhook = (url: string, secret?: string | null) => [{ type: 'webhook', url, secret }]

afterEach(() => {
  delete process.env[ALLOW_PRIVATE_ENV]
})

test('list steps need a list id', () => {
  expect(StepsSchema.safeParse([{ type: 'add_to_list', listId: 'l1' }, { type: 'remove_from_list', listId: 'l1' }]).success).toBe(true)
  expect(StepsSchema.safeParse([{ type: 'add_to_list', listId: '' }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ type: 'remove_from_list' }]).success).toBe(false)
})

test('a webhook step takes an https URL and an optional secret of at least 16 characters', () => {
  expect(StepsSchema.safeParse(webhook('https://hooks.example.com/in')).success).toBe(true)
  expect(StepsSchema.safeParse(webhook('https://hooks.example.com/in', null)).success).toBe(true)
  expect(StepsSchema.safeParse(webhook('https://hooks.example.com/in', 'a-very-long-signing-secret')).success).toBe(true)
  expect(StepsSchema.safeParse(webhook('https://hooks.example.com/in', 'short')).success).toBe(false)
  expect(StepsSchema.safeParse(webhook('http://hooks.example.com/in')).success).toBe(false)
  expect(StepsSchema.safeParse(webhook('')).success).toBe(false)
})

test('a webhook step refuses private addresses unless they are explicitly allowed', () => {
  for (const url of ['https://localhost/in', 'https://127.0.0.1/in', 'https://10.0.0.5/in', 'https://[::1]/in', 'https://169.254.169.254/latest']) {
    expect(StepsSchema.safeParse(webhook(url)).success).toBe(false)
  }
  process.env[ALLOW_PRIVATE_ENV] = 'true'
  expect(StepsSchema.safeParse(webhook('https://127.0.0.1/in')).success).toBe(true)
})
