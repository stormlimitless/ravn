import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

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

test('save a segment, branch an automation on the same filter and follow the matching arm', async ({ page }) => {
  const stamp = Date.now()
  const plan = `pro-${stamp}`
  const listName = `Branch ${stamp}`
  const email = `branch-${stamp}@example.com`

  // The trigger fires on subscription, so the list and the automation both exist before the contact does.
  await page.goto('/lists')
  await page.getByLabel('List name').fill(listName)
  await page.getByRole('button', { name: 'Create list' }).click()
  await expect(page).toHaveURL(new RegExp(`/lists/branch-${stamp}$`))

  await page.goto('/segments/new')
  await page.getByLabel('Name', { exact: true }).fill(`E2E ${stamp}`)
  await page.getByRole('button', { name: 'Add condition' }).click()
  await page.getByLabel('Condition kind').selectOption('attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill(plan)
  await expect(page.getByText(/\d+ matching contacts/)).toBeVisible()
  await page.getByRole('button', { name: 'Save segment' }).click()
  await expect(page).toHaveURL(new RegExp(`/segments/e2e-${stamp}$`))

  await page.goto('/automations/new')
  await page.getByLabel('Name', { exact: true }).fill(`Branchy ${stamp}`)
  await page.getByLabel('Trigger').selectOption('list_subscribed')
  await page.getByLabel('List', { exact: true }).selectOption({ label: listName })

  await page.getByRole('button', { name: 'Add branch step' }).click()
  await page.getByRole('button', { name: 'Add send step' }).click()
  await page.getByRole('button', { name: 'Add exit step' }).click()
  await page.getByRole('button', { name: 'Add send step' }).click()

  await page.getByLabel('Condition kind').selectOption('attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill(plan)
  await page.getByLabel('If it matches, go to').selectOption({ label: 'Step 2' })
  await page.getByLabel('Otherwise').selectOption({ label: 'Step 4' })
  await page.getByLabel('Step 2 subject').fill(`Pro path ${stamp}`)
  await page.getByLabel('Step 4 subject').fill(`Free path ${stamp}`)

  await page.getByRole('button', { name: 'Activate' }).click()
  await expect(page).toHaveURL(/\/automations\/[a-z0-9]+$/)
  await expect(page.getByText('active', { exact: true })).toBeVisible()
  const automationUrl = page.url()

  // Imported rather than typed, because the import is the only UI that sets a contact attribute.
  await page.goto('/contacts/import')
  const csv = `email,plan\n${email},${plan}`
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await page.getByLabel('Import plan as').selectOption('attribute')
  await page.getByLabel('Target list').selectOption({ label: listName })
  await page.getByRole('button', { name: 'Start import' }).click()
  await expect(page.getByText('Processing…')).toBeVisible()

  // The import job subscribes the contact, which enqueues the run; the second pass executes it.
  runJobs()
  runJobs()

  await page.goto(automationUrl)
  const runRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: email }) })
  await expect(runRow).toBeVisible()
  await expect(runRow.getByText('completed', { exact: true })).toBeVisible()
  // One-based: the branch, then the then arm's send, then the exit. The otherwise arm is step 4.
  await expect(runRow.getByText('1 → 2 → 3')).toBeVisible()

  await page.goto(`/contacts?search=branch-${stamp}`)
  await page.getByRole('link', { name: email }).click()
  await expect(page.getByRole('link', { name: `Pro path ${stamp}` })).toBeVisible()
  await expect(page.getByRole('link', { name: `Free path ${stamp}` })).toHaveCount(0)
})
