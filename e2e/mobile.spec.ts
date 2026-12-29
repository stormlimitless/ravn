import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('on a phone the sidebar is a menu, and no page scrolls sideways', async ({ page }) => {
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Campaigns' }).click()
  await expect(page).toHaveURL('/campaigns')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  for (const path of ['/overview', '/campaigns', '/contacts', '/audience', '/content', '/templates', '/templates/new', '/settings']) {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})

test('on a phone the automation editor drops the diagram and keeps its save buttons in reach', async ({ page }) => {
  await page.goto('/automations/new?recipe=welcome')
  await expect(page.getByLabel('Step 1 subject')).toBeVisible()
  await expect(page.locator('.react-flow')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Activate' })).toBeInViewport()
})
