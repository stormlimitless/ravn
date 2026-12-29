import { expect, test } from '@playwright/test'

test('signup, create api key, sign out', async ({ page }) => {
  const email = `owner-${Date.now()}@example.com`
  await page.goto('/signup')
  await page.getByLabel('Your name').fill('Owner')
  await page.getByLabel('Organization').fill(`Org ${Date.now()}`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/overview/)
  // A brand-new org lands on the setup guide with nothing ticked off.
  await expect(page.getByText('Set up the basics').first()).toBeVisible()

  await page.goto('/api-keys')
  await page.getByRole('button', { name: 'Create API key' }).click()
  await page.getByLabel('Name').fill('Backend')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('dialog').locator('code', { hasText: /^ravn_live_/ })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('cell', { name: 'Backend' })).toBeVisible()

  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
})
