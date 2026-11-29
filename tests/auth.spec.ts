import { test, expect } from '@playwright/test'

async function signInToLocalDemo(page: import('@playwright/test').Page) {
  await page.goto('/dental-clinic-manager/#/login')
  await page.getByLabel('Demo ID').fill('djoe')
  await page.getByLabel('Password').fill('djoe123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
}

test('requires local demo sign-in and accepts the configured dummy credentials', async ({
  page,
}) => {
  await page.goto('/dental-clinic-manager/#/login')

  await expect(
    page.getByRole('heading', { name: 'Sign in to your clinic' }),
  ).toBeVisible()
  await expect(page.getByRole('status')).toContainText('ID djoe')
  await expect(page.getByLabel('Demo ID')).toBeVisible()

  await page.getByLabel('Demo ID').fill('djoe')
  await page.getByLabel('Password').fill('djoe123')
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
})

test('clears clinic data without removing unrelated browser storage', async ({
  page,
}) => {
  await signInToLocalDemo(page)
  await page.evaluate(() => {
    localStorage.setItem('joshi-dental-clinic-patients', '[{"id":"old"}]')
    localStorage.setItem('joshi-dental-clinic-expenses', '[{"id":"old"}]')
    localStorage.setItem('unrelated-setting', 'keep')
  })

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Clear all local data' }).click()

  await expect
    .poll(() =>
      page.evaluate(() => ({
        clinicKeys: Object.keys(localStorage).filter((key) =>
          key.startsWith('joshi-dental-clinic-'),
        ),
        unrelatedSetting: localStorage.getItem('unrelated-setting'),
      })),
    )
    .toEqual({ clinicKeys: [], unrelatedSetting: 'keep' })
})
