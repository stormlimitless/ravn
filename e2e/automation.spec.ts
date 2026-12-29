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

test('build a welcome series, add a contact to its list and follow the run to completion', async ({ page }) => {
  const stamp = Date.now()
  const listName = `Auto ${stamp}`
  await page.goto('/lists')
  await page.getByLabel('List name').fill(listName)
  await page.getByRole('button', { name: 'Create list' }).click()
  await expect(page).toHaveURL(new RegExp(`/lists/auto-${stamp}$`))

  await page.goto('/automations/new')
  await page.getByLabel('Name', { exact: true }).fill(`Series ${stamp}`)
  await choose(page, page.getByLabel('Trigger'), 'A contact subscribes to a list')
  await choose(page, page.getByLabel('List', { exact: true }), listName)
  await page.getByRole('button', { name: 'Add send step' }).click()
  await page.getByLabel('Step 1 subject').fill(`Welcome {{contact.firstName}} ${stamp}`)
  await expect(page.getByText('Subject: Welcome Sample')).toBeVisible()
  await page.getByRole('button', { name: 'Add wait step' }).click()
  await page.getByRole('button', { name: 'Add send step' }).click()
  await page.getByLabel('Step 3 subject').fill(`Day two ${stamp}`)
  await page.getByRole('button', { name: 'Activate' }).click()
  await expect(page).toHaveURL(/\/automations\/[a-z0-9]+$/)
  await expect(page.getByText('active', { exact: true })).toBeVisible()
  const automationUrl = page.url()

  await page.goto('/contacts?search=contact0')
  await page.getByRole('link', { name: 'contact0@example.com' }).click()
  await page.getByRole('tab', { name: /^Lists/ }).click()
  await choose(page, page.getByLabel('Add to list'), listName)
  await page.getByRole('button', { name: 'Add to list' }).click()
  // The contact page is tabbed: runs and messages each live behind their own tab.
  const openTab = (name: RegExp) => page.getByRole('tab', { name }).click()
  // The seeded contact keeps every run it has ever had, so each assertion names this run's row.
  const runRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: `Series ${stamp}` }) })
  await openTab(/^Automations/)
  await expect(runRow).toBeVisible()
  await expect(runRow.getByText('running', { exact: true })).toBeVisible()

  runJobs()
  await page.reload()
  await openTab(/^Messages/)
  await expect(page.getByRole('link', { name: `Welcome Ola ${stamp}` })).toBeVisible()
  await openTab(/^Automations/)
  await expect(runRow.getByText('2 of 3')).toBeVisible()

  runJobs('--skip-waits')
  await page.reload()
  await openTab(/^Messages/)
  await expect(page.getByRole('link', { name: `Day two ${stamp}` })).toBeVisible()
  await openTab(/^Automations/)
  await expect(runRow.getByText('completed', { exact: true })).toBeVisible()

  await page.goto(automationUrl)
  await expect(page.getByRole('link', { name: 'contact0@example.com' })).toBeVisible()
  await expect(page.getByText('3 of 3')).toBeVisible()
})
