import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('dev@ravn.local')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/overview/)
})

/** Create → name it → the template picker → an empty canvas. Returns the campaign's URL. */
async function createDraft(page: Page, name: string): Promise<string> {
  await page.goto('/campaigns/new')
  await page.getByLabel('Internal email name').fill(name)
  await page.getByRole('button', { name: 'Create email' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/start$/)
  await page.getByRole('button', { name: 'Start from scratch' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/design$/)
  return page.url().replace(/\/design$/, '')
}

test('edit a draft design in the full-screen builder and come back to the checklist', async ({ page }) => {
  const campaignUrl = await createDraft(page, `Design spec ${Date.now()}`)
  await page.goto(campaignUrl)
  await page.getByRole('link', { name: 'Edit design' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}\/design$/)

  // Full screen means the dashboard shell is gone and the builder's own rail is in its place.
  await expect(page.getByRole('navigation', { name: 'Editor panels' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Save and exit' })).toBeVisible()

  // Clicking a tile is the keyboard-reachable equivalent of dragging it in; it selects what it adds,
  // which swaps the Add panel for the inspector of the new block.
  await page.getByRole('button', { name: 'Heading', exact: true }).click()
  // Scoped to the panel: the canvas block carries its own toolbar with the same controls.
  const inspector = page.getByRole('complementary')
  await expect(inspector.getByRole('button', { name: 'Delete block' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Heading' })).toBeVisible()

  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(campaignUrl)
  await expect(page.getByRole('heading', { name: /Design spec/ })).toBeVisible()
})

test('write rich text on the canvas and have the formatting survive a save', async ({ page }) => {
  const designUrl = `${await createDraft(page, `Rich text ${Date.now()}`)}/design`
  await page.goto(designUrl)
  await page.getByRole('button', { name: 'Paragraph', exact: true }).click()

  // Text is edited where it is read: click it on the canvas and type.
  const editable = page.getByRole('textbox', { name: 'Write something here.' })
  await editable.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Totally bold')
  await expect(editable).toHaveText('Totally bold')

  await page.keyboard.press('ControlOrMeta+a')
  await page.getByRole('button', { name: 'Bold' }).click()
  await expect(editable.locator('b')).toHaveText('Totally bold')

  await page.keyboard.press('ControlOrMeta+a')
  await page.getByRole('button', { name: 'Add link' }).click()
  await page.getByLabel('Link URL').fill('https://ravn.test/offer')
  await page.getByLabel('Link URL').press('Enter')
  await expect(editable.locator('a')).toHaveAttribute('href', 'https://ravn.test/offer')

  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}$/)

  // Reopening proves it round-tripped through the sanitizer, the renderer and the parser.
  await page.goto(designUrl)
  const reopened = page.getByRole('textbox', { name: 'Write something here.' })
  await expect(reopened.locator('b')).toHaveText('Totally bold')
  await expect(reopened.locator('a')).toHaveAttribute('href', 'https://ravn.test/offer')
})

test('give a row a background, padding and a device it hides on', async ({ page }) => {
  const designUrl = `${await createDraft(page, `Layout ${Date.now()}`)}/design`
  await page.goto(designUrl)
  await page.getByRole('button', { name: 'Paragraph', exact: true }).click()

  // The Layout panel belongs to the row, so it only appears for a top-level block.
  await page.getByLabel('Layout background hex').fill('#ff0000')
  await page.getByLabel('Padding top').fill('12')
  await page.getByLabel('Visibility').click()
  await page.getByRole('option', { name: 'Hide on mobile' }).click()
  await expect(page.getByText('Hidden on mobile')).toBeHidden()

  await page.getByRole('button', { name: 'Mobile' }).click()
  await expect(page.getByText('Hidden on mobile')).toBeVisible()

  await page.getByRole('button', { name: 'Save and exit' }).click()
  await expect(page).toHaveURL(/\/campaigns\/c[a-z0-9]{10,}$/)

  await page.goto(designUrl)
  // Nothing is selected after a reload, so the row panel is not on screen at all.
  await expect(page.getByLabel('Layout background hex')).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Write something here.' }).click()
  await expect(page.getByLabel('Layout background hex')).toHaveValue('#ff0000')
  await expect(page.getByLabel('Padding top')).toHaveValue('12')
})
