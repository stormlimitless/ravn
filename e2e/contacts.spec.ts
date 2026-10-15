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

test('filters are shareable, and a search that matches nothing says so', async ({ page }) => {
  await page.goto('/contacts?q=nobody-here-at-all')
  await expect(page.getByText('No contacts match “nobody-here-at-all”.')).toBeVisible()
  // Clear restores the unfiltered list rather than just emptying the search box.
  await page.getByRole('link', { name: 'Clear' }).click()
  await expect(page).toHaveURL('/contacts')
  await expect(page.getByRole('heading', { name: 'Contacts' })).toBeVisible()
})
