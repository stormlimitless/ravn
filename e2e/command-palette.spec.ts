import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('⌘K jumps to a page, and finds a contact by part of its address', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k')
  const input = page.getByRole('dialog', { name: 'Search and jump' }).getByLabel('Search')
  await input.fill('segm')
  await expect(page.getByRole('option', { name: /^Segments/ })).toHaveAttribute('aria-selected', 'true')
  await input.press('Enter')
  await expect(page).toHaveURL('/segments')
  await expect(page.getByRole('dialog', { name: 'Search and jump' })).toBeHidden()

  await page.getByRole('button', { name: /Search/ }).first().click()
  await page.getByRole('dialog', { name: 'Search and jump' }).getByLabel('Search').fill('contact0@')
  await page.getByRole('option', { name: /contact0@example\.com/ }).click()
  await expect(page).toHaveURL(/\/contacts\/c[a-z0-9]+$/)
})
