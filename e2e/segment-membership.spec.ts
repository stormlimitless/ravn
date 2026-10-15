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

test('track a segment, and start a run only for the contact that entered it afterwards', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', (err) => crashes.push(err.message))

  const stamp = Date.now()
  const plan = `pro-${stamp}`
  const segmentName = `Tracked ${stamp}`
  const already = `already-${stamp}@example.com`
  const later = `later-${stamp}@example.com`
  const subject = `Entered ${stamp}`

  // Imported rather than typed, because the import is the only UI that sets a contact attribute.
  // One contact matches from the start; the other is what the sweep must notice later.
  await page.goto('/contacts/import')
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(`email,plan\n${already},${plan}\n${later},free`) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await choose(page, page.getByLabel('Import plan as'), 'Attribute')
  await page.getByRole('button', { name: 'Start import' }).click()
  runJobs()
  await page.reload()
  await expect(page.getByText('Imported 2 contacts.')).toBeVisible()

  await page.goto('/segments/new')
  await page.getByLabel('Name', { exact: true }).fill(segmentName)
  await page.getByRole('button', { name: 'Add condition' }).click()
  await choose(page, page.getByLabel('Condition kind'), 'Attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill(plan)
  await expect(page.getByText('1 matching contacts')).toBeVisible()
  await page.getByRole('button', { name: 'Save segment' }).click()
  await expect(page).toHaveURL(new RegExp(`/segments/tracked-${stamp}$`))
  const segmentUrl = page.url()

  await page.getByRole('button', { name: 'Track membership' }).click()
  await expect(page.getByRole('button', { name: 'Stop tracking membership' })).toBeVisible()
  await expect(page.getByText('not swept yet')).toBeVisible()

  await page.goto('/automations/new')
  await page.getByLabel('Name', { exact: true }).fill(`On entry ${stamp}`)
  await choose(page, page.getByLabel('Trigger'), 'A contact enters a segment')
  await choose(page, page.getByLabel('Segment', { exact: true }), segmentName)
  await page.getByRole('button', { name: 'Add send step' }).click()
  await page.getByLabel('Step 1 subject').fill(subject)
  await page.getByRole('button', { name: 'Activate' }).click()
  await expect(page).toHaveURL(/\/automations\/[a-z0-9]+$/)
  await expect(page.getByText('active', { exact: true })).toBeVisible()
  const automationUrl = page.url()

  // The point of this spec. The seed populates membership from contacts that already match, and
  // must start nothing: an implementation that fires on seeding passes every other step and fails here.
  runJobs('--sweep-segments')
  await page.goto(automationUrl)
  await expect(page.getByRole('link', { name: already })).toHaveCount(0)
  await expect(page.getByRole('link', { name: later })).toHaveCount(0)

  await page.goto(segmentUrl)
  await expect(page.getByText('members,')).toBeVisible()
  await expect(page.getByText('1', { exact: true }).first()).toBeVisible()

  // Now move the second contact into the segment. Re-importing the same address merges the attribute.
  await page.goto('/contacts/import')
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(`email,plan\n${later},${plan}`) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await choose(page, page.getByLabel('Import plan as'), 'Attribute')
  await page.getByRole('button', { name: 'Start import' }).click()
  runJobs()
  await page.reload()
  await expect(page.getByText('Imported 1 contact')).toBeVisible()

  runJobs('--sweep-segments')

  await page.goto(automationUrl)
  const runRow = page.getByRole('row').filter({ has: page.getByRole('link', { name: later }) })
  await expect(runRow).toBeVisible()
  // Still nothing for the contact that was already in the segment when tracking started.
  await expect(page.getByRole('link', { name: already })).toHaveCount(0)

  await page.goto(`/contacts?search=later-${stamp}`)
  await page.getByRole('link', { name: later }).click()
  // Messages live behind their own tab on the contact page.
  await page.getByRole('tab', { name: /^Messages/ }).click()
  await expect(page.getByRole('link', { name: subject })).toBeVisible()

  expect(crashes).toEqual([])
})
