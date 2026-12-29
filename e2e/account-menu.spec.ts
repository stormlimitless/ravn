import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('the theme choice sticks across a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Light' }).click()
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
})

test('the overview switches its date range', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Date range' }).getByRole('link', { name: '7 days' }).click()
  await expect(page).toHaveURL(/range=7/)
  await expect(page.getByText('vs previous 7 days').first()).toBeVisible()
})

test('the sidebar collapses to icons and stays that way', async ({ page }) => {
  const sidebar = page.locator('aside')
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(sidebar).toHaveAttribute('data-collapsed', 'true')
  await sidebar.getByRole('button', { name: 'Audience' }).click()
  await page.getByRole('menuitem', { name: 'All contacts' }).click()
  await expect(page).toHaveURL(/\/contacts$/)
  await page.reload()
  await expect(sidebar).toHaveAttribute('data-collapsed', 'true')
  await page.keyboard.press('ControlOrMeta+b')
  await expect(sidebar).toHaveAttribute('data-collapsed', 'false')
  await expect(sidebar.getByRole('link', { name: 'Campaigns' })).toBeVisible()
})
