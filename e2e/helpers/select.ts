import type { Locator, Page } from '@playwright/test'

/**
 * The app's selects are base-ui listbox buttons, not native `<select>` elements, so Playwright's
 * `selectOption` cannot drive them and options are picked by their visible label rather than their
 * value: open the trigger, then click the option.
 */
export async function choose(page: Page, trigger: Locator, option: string | RegExp): Promise<void> {
  await trigger.click()
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click()
}
