import { test, expect } from '@playwright/test'

const clinicId = '00000000-0000-4000-8000-000000000001'
const adminId = '11111111-1111-4111-8111-111111111111'
const now = '2026-01-01T00:00:00.000Z'

async function mockUser(
  page: import('@playwright/test').Page,
  platformAdmin: boolean,
) {
  const user = {
    id: adminId,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'admin@example.com',
    email_confirmed_at: now,
    phone: '',
    app_metadata: {
      provider: 'email',
      providers: ['email'],
      ...(platformAdmin ? { platform_admin: true } : {}),
    },
    user_metadata: {},
    identities: [],
    created_at: now,
    updated_at: now,
  }

  await page.route('**/auth/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/token')) {
      await route.fulfill({
        json: {
          access_token: 'test-access-token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: 'test-refresh-token',
          user,
        },
      })
      return
    }
    await route.fulfill({ json: user })
  })

  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (path.endsWith('/clinic_members')) {
      const membership = { clinic_id: clinicId, role: 'doctor' }
      await route.fulfill({
        json: url.searchParams.has('user_id') ? membership : [{
          ...membership,
          user_id: adminId,
          is_active: true,
        }],
      })
      return
    }
    if (path.endsWith('/clinics')) {
      await route.fulfill({
        json: [{
          id: clinicId,
          name: 'Bright Smile Dental Clinic',
          clinic_name_setup_complete: true,
          created_at: now,
        }],
      })
      return
    }
    if (path.endsWith('/clinic_records')) {
      await route.fulfill({
        json: [{
          clinic_id: clinicId,
          collection: 'patients',
          record_key: 'patient-1',
          data: { id: 'patient-1' },
          updated_at: now,
          created_at: now,
        }],
      })
      return
    }
    await route.fulfill({ json: [] })
  })
}

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/dental-clinic-manager/#/login')
  await page.getByLabel('Email').fill('admin@example.com')
  await page.getByLabel('Password').fill('test-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('platform admin receives a separate analytics console', async ({ page }) => {
  await mockUser(page, true)
  await signIn(page)

  await expect(page.getByRole('heading', { name: 'Operations overview' })).toBeVisible()
  await expect(page.getByText('Platform administration')).toBeVisible()
  await expect(page.getByText('Active accounts')).toBeVisible()
  await expect(page.getByText('Bright Smile Dental Clinic')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open platform helpdesk' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open workspace' })).toBeVisible()
})

test('clinic accounts do not receive the platform admin interface', async ({ page }) => {
  await mockUser(page, false)
  await signIn(page)

  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Operations overview' })).not.toBeVisible()
  await expect(page.getByRole('link', { name: 'Platform Admin' })).toHaveCount(0)
})
