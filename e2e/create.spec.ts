import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

test('the sidebar Create button opens a hub whose every destination resolves', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Create' }).click()
  await expect(page).toHaveURL('/create')
  await expect(page.getByRole('heading', { name: 'Create' })).toBeVisible()

  // Hrefs are not type-checked (no typedRoutes), so each one is followed rather than trusted.
  const hrefs = await page.locator('main a[href^="/"]').evaluateAll((links) =>
    links.map((l) => l.getAttribute('href')).filter((h): h is string => !!h)
  )
  expect(hrefs.length).toBeGreaterThanOrEqual(7)
  for (const href of new Set(hrefs)) {
    const response = await page.request.get(href)
    expect(response.status(), `${href} should resolve`).toBe(200)
  }
})
