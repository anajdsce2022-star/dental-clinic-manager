import { existsSync, readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'

const localEnv = existsSync('.env.local')
  ? readFileSync('.env.local', 'utf8')
  : ''
const hasSupabaseConfig =
  Boolean(process.env.VITE_SUPABASE_URL) &&
  Boolean(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  /^VITE_SUPABASE_URL=https?:\/\/\S+/m.test(localEnv) &&
    /^VITE_SUPABASE_PUBLISHABLE_KEY=\S+/m.test(localEnv)

test.skip(!hasSupabaseConfig, 'Requires Supabase configuration.')

test('requests a password reset without exposing whether the email exists', async ({
  page,
}) => {
  let redirectTo = ''
  await page.route('**/auth/v1/recover**', async (route) => {
    redirectTo =
      new URL(route.request().url()).searchParams.get('redirect_to') ?? ''
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    })
  })

  await page.goto('/dental-clinic-manager/#/login')
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await page.getByLabel('Email').fill('clinic@example.com')
  await page.getByRole('button', { name: 'Send reset link' }).click()

  await expect(page.getByRole('status')).toContainText(
    'If an account exists for this email',
  )
  expect(redirectTo).toContain('password-reset=1')
})

test('shows a recovery error page when a reset link has no valid session', async ({
  page,
}) => {
  await page.goto('/dental-clinic-manager/?password-reset=1#/reset-password')

  await expect(page.getByText('This reset link is invalid or expired.')).toBeVisible()
})
