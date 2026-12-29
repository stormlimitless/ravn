import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('filter messages and open a bounced message with its timeline', async ({ page }) => {
  await page.goto('/messages?state=bounced')
  const row = page.getByRole('row').filter({ hasText: 'bounced' }).first()
  await expect(row).toBeVisible()
  await row.getByRole('link').click()
  await expect(page.getByText('Timeline')).toBeVisible()
  await expect(page.getByText('Permanent')).toBeVisible()
  await page.goto('/suppressions')
  await expect(page.getByRole('cell', { name: 'hardBounce' }).first()).toBeVisible()
})

test('state tabs and filter pills narrow the message log', async ({ page }) => {
  await page.goto('/messages')
  await page.getByRole('navigation', { name: 'Delivery state' }).getByRole('link', { name: /^bounced/i }).click()
  await expect(page).toHaveURL(/state=bounced/)
  await expect(page.getByRole('row').filter({ hasText: 'Delivered' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Tag' }).click()
  await page.getByRole('option', { name: 'newsletter' }).click()
  await expect(page).toHaveURL(/tag=newsletter/)
  await expect(page).toHaveURL(/state=bounced/)
})
