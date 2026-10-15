import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('create a template and see the live preview', async ({ page }) => {
  const slug = `e2e-${Date.now()}`
  await page.goto('/templates/new')
  // The picker opens on the catalog; hand-written templates live behind the second tab.
  await page.getByRole('link', { name: 'Code your own' }).click()
  await page.getByLabel('Slug').fill(slug)
  await page.getByLabel('Name').fill('E2E template')
  await page.getByLabel('Subject').fill('Hi {{name}} and {{missing}}')
  await expect(page.getByText('Unresolved variable "missing" in subject')).toBeVisible()
  await expect(page.getByText('Subject: Hi Ola and ')).toBeVisible()
  await page.getByRole('button', { name: 'Create template' }).click()
  await expect(page).toHaveURL(new RegExp(`/templates/${slug}`))
  await page.getByLabel('Subject').fill('Hi {{name}}')
  await page.getByRole('button', { name: 'Save new version' }).click()
  await expect(page.getByText('Saved as a new version.')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'v2' }).filter({ hasText: 'Hi {{name}}' })).toBeVisible()
})
