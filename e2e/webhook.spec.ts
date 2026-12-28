import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { choose } from './helpers/select'

const E2E_DATABASE_URL = 'postgresql://ravn:ravn@localhost:15433/ravn_e2e'

function runJobs(...flags: string[]) {
  execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'e2e/helpers/run-jobs.ts', ...flags], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: 'inherit' })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('create a webhook endpoint, send a campaign and see the delivery', async ({ page }) => {
  const stamp = Date.now()
  const url = `https://webhook.test/hook-${stamp}`
  const listName = `E2E ${stamp}`
  const email = `e2e-${stamp}@example.com`

  await page.goto('/webhooks')
  await page.getByLabel('Endpoint URL').fill(url)
  await page.getByLabel('Description').fill(`Spec ${stamp}`)
  // The label is shared with base-ui's hidden proxy input, so target the checkbox role.
  await page.getByRole('checkbox', { name: 'campaign.sent' }).check()
  await page.getByRole('button', { name: 'Save endpoint' }).click()
  await expect(page.getByText('whsec_')).toBeVisible()

  const endpointRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: url }) })
  await expect(endpointRow).toBeVisible()

  // Reuse the CSV import / campaign send flow already proven end to end in campaign.spec.ts,
  // kept to a single recipient since the campaign mechanics are not what this spec is testing.
  await page.goto('/lists')
  await page.getByLabel('List name').fill(listName)
  await page.getByRole('button', { name: 'Create list' }).click()
  await expect(page).toHaveURL(new RegExp(`/lists/e2e-${stamp}$`))

  await page.goto('/contacts/import')
  const csv = `email,first name\n${email},Person`
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await choose(page, page.getByLabel('Target list'), listName)
  await page.getByRole('button', { name: 'Start import' }).click()
  await expect(page.getByText('Processing…')).toBeVisible()
  runJobs()
  await page.reload()
  await expect(page.getByText('Imported 1 contacts.')).toBeVisible()

  await page.goto('/campaigns/new')
  await page.getByLabel('Internal email name').fill(`Campaign ${stamp}`)
  await choose(page, page.getByLabel('Audience'), listName)
  await page.getByRole('button', { name: 'Create email' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/start$/)
  await page.getByRole('button', { name: 'Start from scratch' }).click()
  await page.getByRole('button', { name: 'Paragraph', exact: true }).click()
  await page.getByRole('textbox', { name: 'Write something here.' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Hello')
  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}$/)
  await page.getByRole('link', { name: 'Edit From' }).click()
  await page.getByLabel('Email address').fill('hello@ravn.local')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('link', { name: 'Edit Subject' }).click()
  await page.getByLabel('Subject', { exact: true }).fill('Hello')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Send( anyway)?$/ }).click()
  await expect(page.getByText('scheduled', { exact: true })).toBeVisible()

  runJobs()
  await page.goto('/webhooks')
  await endpointRow.getByRole('link', { name: url }).click()
  const deliveryRow = page.getByRole('row').filter({ hasText: 'campaign.sent' }).first()
  await expect(deliveryRow.getByText('delivered', { exact: true })).toBeVisible()
})
