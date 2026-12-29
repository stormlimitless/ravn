import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('design a template in the drag-and-drop builder, save it as a version and restore the first one', async ({ page }) => {
  await page.goto('/templates/new')
  await page.getByRole('button', { name: /Blank design/ }).click()
  await expect(page).toHaveURL(/\/templates\/[a-z0-9-]+\/design$/)
  const templateUrl = page.url().replace(/\/design$/, '')

  // Templates do not autosave: every save is a version, so Save is explicit.
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Heading', exact: true }).click()
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  await save.click()
  await expect(page.getByText('Saved as a new version')).toBeVisible()

  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(templateUrl)
  const versions = page.getByRole('row').filter({ hasText: 'Builder' })
  await expect(versions).toHaveCount(2)
  await expect(page.getByRole('radio', { name: 'Builder' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('button', { name: 'Restore v1' }).click()
  await expect(page.getByText('Version v1 is restored as v3.')).toBeVisible()
})
