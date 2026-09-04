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
