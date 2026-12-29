import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('add a contact from the list, then find it by search', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`
  await page.goto('/contacts')
  await expect(page.getByRole('heading', { name: 'Contacts' })).toBeVisible()
  await expect(page.getByText(/total contacts\./)).toBeVisible()

  await page.getByRole('button', { name: 'Add contacts' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('First name').fill('Ola')
  await page.getByRole('button', { name: 'Add contact' }).click()
  await expect(page).toHaveURL(/\/contacts\/[a-z0-9]+$/)

  await page.goto('/contacts')
  await page.getByLabel('Search contacts').fill(email)
  await page.getByLabel('Search contacts').press('Enter')
  await expect(page).toHaveURL(/\/contacts\?q=/)
  await expect(page.getByRole('link', { name: email })).toBeVisible()
  await expect(page.getByText('Showing results 1 - 1 of 1')).toBeVisible()
})

test('select contacts, tag them in bulk, then delete them', async ({ page }) => {
  const prefix = `bulk-${Date.now()}`
  const email = `${prefix}@example.com`
  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Add contacts' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Add contact' }).click()
  await expect(page).toHaveURL(/\/contacts\/[a-z0-9]+$/)

  await page.goto(`/contacts?q=${prefix}`)
  await page.getByLabel('Select every contact on this page').click()
  await expect(page.getByText('1 selected')).toBeVisible()

  await page.getByLabel('Tag to add').fill('bulk-tagged')
  await page.getByRole('button', { name: 'Add tag' }).click()
  await expect(page.getByRole('link', { name: 'bulk-tagged' })).toBeVisible()
  // A completed bulk action clears the selection rather than leaving a stale toolbar.
  await expect(page.getByText('1 selected')).toBeHidden()

  await page.getByLabel('Select every contact on this page').click()
  await page.getByRole('button', { name: 'Unsubscribe' }).click()
  // Scoped to the table: "Unsubscribed" is also a sidebar link.
  await expect(page.locator('tbody').getByText('unsubscribed')).toBeVisible()

  await page.getByLabel('Select every contact on this page').click()
  await page.getByRole('button', { name: 'Delete selected contacts' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText(`No contacts match “${prefix}”.`)).toBeVisible()
})

// Paging and filtering are soft navigations that keep the selection provider mounted. Without a
// reset, a selection made here would stay armed — and deletable — while other rows are on screen.
test('navigating to a different row set drops the selection', async ({ page }) => {
  // Self-contained: other specs import contacts, so anything seeded may be off the first page.
  // Two contacts, one tagged, so filtering by that tag genuinely changes which rows are on screen.
  const prefix = `sel-${Date.now()}`
  for (const suffix of ['a', 'b']) {
    await page.goto('/contacts')
    await page.getByRole('button', { name: 'Add contacts' }).click()
    await page.getByLabel('Email address').fill(`${prefix}-${suffix}@example.com`)
    await page.getByRole('button', { name: 'Add contact' }).click()
    await expect(page).toHaveURL(/\/contacts\/[a-z0-9]+$/)
  }

  await page.goto(`/contacts?q=${prefix}`)
  await page.getByLabel(`Select ${prefix}-a@example.com`).click()
  await page.getByLabel('Tag to add').fill(prefix)
  await page.getByRole('button', { name: 'Add tag' }).click()
  await expect(page.getByRole('link', { name: prefix, exact: true })).toBeVisible()

  await page.getByLabel('Select every contact on this page').click()
  await expect(page.getByText('2 selected')).toBeVisible()
  await page.getByRole('link', { name: prefix, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`tag=${prefix}`))
  await expect(page.getByText(/\d+ selected/)).toBeHidden()
})

test('filters are shareable, and a search that matches nothing says so', async ({ page }) => {
  await page.goto('/contacts?q=nobody-here-at-all')
  await expect(page.getByText('No contacts match “nobody-here-at-all”.')).toBeVisible()
  // Clear restores the unfiltered list rather than just emptying the search box.
  await page.getByRole('link', { name: 'Clear' }).click()
  await expect(page).toHaveURL('/contacts')
  await expect(page.getByRole('heading', { name: 'Contacts' })).toBeVisible()
})

test('edit a profile and see the activity timeline', async ({ page }) => {
  const email = `e2e-profile-${Date.now()}@example.com`
  await page.goto('/contacts')
  await page.getByRole('button', { name: 'Add contacts' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Add contact' }).click()
  await expect(page.getByRole('heading', { name: email })).toBeVisible()
  await expect(page.getByText('Added by an admin')).toBeVisible()

  await page.getByRole('button', { name: 'Edit profile' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('First name').fill('Ingrid')
  await dialog.getByLabel('Last name').fill('Berg')
  await dialog.getByRole('button', { name: 'Add attribute' }).click()
  await dialog.getByLabel('Attribute 1 name').fill('plan')
  await dialog.getByLabel('Attribute 1 value').fill('pro')
  await dialog.getByRole('button', { name: 'Save profile' }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole('heading', { name: 'Ingrid Berg' })).toBeVisible()
  await page.getByRole('tab', { name: /Attributes/ }).click()
  await expect(page.getByText('pro', { exact: true })).toBeVisible()
})
