import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('turning the public archive on publishes a page, and turning it off takes it down', async ({ page, request }) => {
  await page.goto('/settings')
  await page.getByRole('checkbox', { name: 'Public newsletter archive' }).click()
  await page.getByRole('button', { name: 'Save' }).first().click()
  const link = page.getByRole('link', { name: /^\/archive\// })
  await expect(link).toBeVisible()
  const path = (await link.textContent())!

  await page.goto(path)
  await expect(page.getByText('Newsletter archive', { exact: true })).toBeVisible()
  expect((await request.get(`${path}/feed.xml`)).headers()['content-type']).toContain('application/rss+xml')

  await page.goto('/settings')
  await page.getByRole('checkbox', { name: 'Public newsletter archive' }).click()
  await page.getByRole('button', { name: 'Save' }).first().click()
  await expect(page.getByRole('link', { name: /^\/archive\// })).toBeHidden()
  expect((await request.get(path)).status()).toBe(404)
})
