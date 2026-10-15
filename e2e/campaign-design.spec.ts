import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('edit a draft design in the full-screen builder and come back to the checklist', async ({ page }) => {
  await page.goto('/campaigns/new')
  await page.getByLabel('Name', { exact: true }).fill(`Design spec ${Date.now()}`)
  await page.getByLabel('Subject').fill('Hello from the builder')
  await page.getByLabel('From address').fill('hello@ravn.local')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}$/)
  const campaignUrl = page.url()

  await page.getByRole('link', { name: 'Edit design' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/design$/)

  // Full screen means the dashboard shell is gone and the builder's own rail is in its place.
  await expect(page.getByRole('navigation', { name: 'Editor panels' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'All contacts' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Save and exit' })).toBeVisible()

  // Clicking a tile is the keyboard-reachable equivalent of dragging it in; it selects what it adds,
  // which swaps the Add panel for the inspector of the new block.
  await page.getByRole('button', { name: 'Heading', exact: true }).click()
  // Scoped to the panel: the canvas block carries its own toolbar with the same controls.
  const inspector = page.getByRole('complementary')
  await expect(inspector.getByRole('button', { name: 'Delete block' })).toBeVisible()
  await expect(inspector.getByRole('textbox').first()).toHaveValue('Heading')

  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(campaignUrl)
  await expect(page.getByRole('heading', { name: /Design spec/ })).toBeVisible()
})
