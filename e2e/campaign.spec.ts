import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { choose } from './helpers/select'

const E2E_DATABASE_URL = 'postgresql://ravn:ravn@localhost:15433/ravn_e2e'

function runJobs() {
  execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'e2e/helpers/run-jobs.ts'], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: 'inherit' })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('import a CSV, send a campaign to that list and read the report', async ({ page }) => {
  const stamp = Date.now()
  const listName = `E2E ${stamp}`
  const emails = [1, 2, 3].map((i) => `e2e-${stamp}-${i}@example.com`)

  await page.goto('/lists')
  await page.getByLabel('List name').fill(listName)
  await page.getByRole('button', { name: 'Create list' }).click()
  await expect(page).toHaveURL(new RegExp(`/lists/e2e-${stamp}$`))

  await page.goto('/contacts/import')
  const csv = ['email,first name', ...emails.map((e, i) => `${e},Person ${i + 1}`)].join('\n')
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await expect(page.getByLabel('Import email as')).toContainText('Email')
  await expect(page.getByLabel('Import first name as')).toContainText('First name')
  await choose(page, page.getByLabel('Target list'), listName)
  await page.getByRole('button', { name: 'Start import' }).click()
  await expect(page.getByText('Processing…')).toBeVisible()
  runJobs()
  await page.reload()
  await expect(page.getByText('Imported 3 contacts.')).toBeVisible()

  await page.goto('/campaigns/new')
  await page.getByLabel('Name', { exact: true }).fill(`Campaign ${stamp}`)
  await page.getByLabel('Subject', { exact: true }).fill('Hello {{contact.firstName}}')
  await choose(page, page.getByLabel('List', { exact: true }), listName)
  await expect(page.getByText('3 eligible recipients')).toBeVisible()
  await page.getByRole('button', { name: 'Send now' }).click()
  await expect(page).toHaveURL(/\/campaigns\/[a-z0-9]+$/)
  await expect(page.getByText('scheduled', { exact: true })).toBeVisible()
  runJobs()
  await page.reload()
  await expect(page.getByText('sent', { exact: true }).first()).toBeVisible()
  for (const email of emails) await expect(page.getByRole('link', { name: email })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: `e2e-${stamp}-` })).toHaveCount(3)
})
