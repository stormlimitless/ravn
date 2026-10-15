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

// Both of these crashed or dead-ended the builder before, and neither is reachable except by
// driving the controls. Nothing is saved, so the spec leaves no residue behind.
test('the filter builder survives the operators that hide their own input', async ({ page }) => {
  // React re-renders through a throwing change handler well enough that the controls stay on screen,
  // so the crash is only visible as an uncaught error in the page.
  const crashes: string[] = []
  page.on('pageerror', (err) => crashes.push(err.message))
  await page.goto('/segments/new')
  await page.getByRole('button', { name: 'Add condition' }).click()
  await choose(page, page.getByLabel('Condition kind'), 'Attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill('pro')
  await expect(page.getByText(/\d+ matching contacts/)).toBeVisible()

  // The value input disappears here, so a value left behind by the previous operator could never
  // be cleared, and the filter would refuse to count or save.
  await choose(page, page.getByLabel('Attribute operator'), 'exists')
  await expect(page.getByLabel('Attribute value')).toHaveCount(0)
  await expect(page.getByText(/\d+ matching contacts/)).toBeVisible()

  await choose(page, page.getByLabel('Attribute operator'), 'eq')
  await expect(page.getByLabel('Attribute value')).toBeVisible()

  // Clearing a date input reports an empty value, which used to throw inside the change handler
  // and take the whole builder down with it.
  await choose(page, page.getByLabel('Condition kind'), 'Created')
  await choose(page, page.getByLabel('Created operator'), 'before')
  await page.getByLabel('Date').fill('')
  await expect(page.getByLabel('Condition kind')).toBeVisible()
  await page.getByLabel('Date').fill('2026-01-01')
  await expect(page.getByText(/\d+ matching contacts/)).toBeVisible()
  expect(crashes).toEqual([])
})

test('narrow a campaign by a segment, then be refused deleting the segment it uses', async ({ page }) => {
  const stamp = Date.now()
  const plan = `pro-${stamp}`
  const listName = `Narrow ${stamp}`
  const segmentName = `Narrowed ${stamp}`

  await page.goto('/lists')
  await page.getByLabel('List name').fill(listName)
  await page.getByRole('button', { name: 'Create list' }).click()
  await expect(page).toHaveURL(new RegExp(`/lists/narrow-${stamp}$`))

  await page.goto('/contacts/import')
  const csv = `email,plan\npro-${stamp}@example.com,${plan}\nfree-${stamp}@example.com,free`
  await page.getByLabel('CSV file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page).toHaveURL(/\/contacts\/import\/[a-z0-9]+$/)
  await choose(page, page.getByLabel('Import plan as'), 'Attribute')
  await choose(page, page.getByLabel('Target list'), listName)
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
  await expect(page).toHaveURL(new RegExp(`/segments/narrowed-${stamp}$`))

  // The list is the audience and the segment only narrows it: two on the list, one in the segment.
  await page.goto('/campaigns/new')
  await page.getByLabel('Internal email name').fill(`Narrowed campaign ${stamp}`)
  await choose(page, page.getByLabel('Audience'), listName)
  await page.getByRole('button', { name: 'Create email' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/start$/)
  await page.getByRole('button', { name: 'Start from scratch' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/design$/)
  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}$/)
  const campaignUrl = page.url()

  // Narrowing now lives in the checklist's To step: the audience, then who inside it.
  await page.getByRole('link', { name: 'Edit To' }).click()
  await expect(page.getByText(/2 recipients/)).toBeVisible()
  await choose(page, page.getByRole('combobox', { name: 'Send to', exact: true }), segmentName)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/1 recipient\b/)).toBeVisible()

  // Reopening the draft must still be narrowed: "all subscribers" would be everyone on the list.
  await page.goto(campaignUrl)
  await page.getByRole('link', { name: 'Edit To' }).click()
  await expect(page.getByRole('combobox', { name: 'Send to', exact: true })).toContainText(segmentName)

  await page.goto('/segments')
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: segmentName }) })
  await row.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('A draft, scheduled or sending campaign still uses this segment.')).toBeVisible()
  await expect(page.getByRole('link', { name: segmentName })).toBeVisible()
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
  await choose(page, page.getByLabel('Condition kind'), 'Attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill(plan)
  await expect(page.getByText(/\d+ matching contacts/)).toBeVisible()
  await page.getByRole('button', { name: 'Save segment' }).click()
  await expect(page).toHaveURL(new RegExp(`/segments/e2e-${stamp}$`))

  await page.goto('/automations/new')
  await page.getByLabel('Name', { exact: true }).fill(`Branchy ${stamp}`)
  await choose(page, page.getByLabel('Trigger'), 'A contact subscribes to a list')
  await choose(page, page.getByLabel('List', { exact: true }), listName)

  await page.getByRole('button', { name: 'Add branch step' }).click()
  await page.getByRole('button', { name: 'Add send step' }).click()
  await page.getByRole('button', { name: 'Add exit step' }).click()
  await page.getByRole('button', { name: 'Add send step' }).click()

  await choose(page, page.getByLabel('Condition kind'), 'Attribute')
  await page.getByLabel('Attribute path').fill('plan')
  await page.getByLabel('Attribute value').fill(plan)
  await choose(page, page.getByLabel('If it matches, go to'), 'Step 2')
  await choose(page, page.getByLabel('Otherwise'), 'Step 4')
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
  await choose(page, page.getByLabel('Import plan as'), 'Attribute')
  await choose(page, page.getByLabel('Target list'), listName)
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
  await expect(runRow.getByLabel('Path: 1 → 2 → 3')).toBeVisible()

  await page.goto(`/contacts?search=branch-${stamp}`)
  await page.getByRole('link', { name: email }).click()
  await page.getByRole('tab', { name: /^Messages/ }).click()
  await expect(page.getByRole('link', { name: `Pro path ${stamp}` })).toBeVisible()
  await expect(page.getByRole('link', { name: `Free path ${stamp}` })).toHaveCount(0)
})
