import { test, expect } from '@playwright/test'

const clinicId = '00000000-0000-4000-8000-000000000001'
const userId = '11111111-1111-4111-8111-111111111111'
const now = '2026-01-01T00:00:00.000Z'

const user = {
  id: userId,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'admin@example.com',
  email_confirmed_at: now,
  phone: '',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  identities: [],
  created_at: now,
  updated_at: now,
}

async function mockAuthAndMembership(page: import('@playwright/test').Page) {
  await page.route('**/auth/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/token')) {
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

  await page.route('**/rest/v1/clinic_members**', async (route) => {
    await route.fulfill({ json: { clinic_id: clinicId, role: 'admin' } })
  })

  await page.route('**/rest/v1/clinics**', async (route) => {
    await route.fulfill({
      json: {
        id: clinicId,
        name: 'Joshi Dental Clinic',
        clinic_name_setup_complete: true,
      },
    })
  })
}

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/dental-clinic-manager/#/login')
  await page.getByLabel('Email').fill('admin@example.com')
  await page.getByLabel('Password').fill('test-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('loads cloud records before unlocking and persists clinic record changes', async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = []

  await mockAuthAndMembership(page)

  await page.route('**/rest/v1/clinic_records**', async (route) => {
    if (route.request().method() === 'GET') {
      await new Promise((resolve) => setTimeout(resolve, 750))
      await route.fulfill({ json: [] })
      return
    }

    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>
      writes.push(body)
      await route.fulfill({
        status: 201,
        json: {
          record_key: body.record_key,
          created_at: now,
          updated_at: now,
        },
      })
      return
    }

    await route.fulfill({ status: 204 })
  })

  await signIn(page)

  await expect(page.getByText('Loading clinic records from secure cloud storage…')).toBeVisible()
  await expect(page.getByText('Here is your clinic overview.')).not.toBeVisible()

  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await page.evaluate(() => {
    const storageKey = 'joshi-dental-clinic-patients'
    localStorage.setItem(storageKey, JSON.stringify([{ id: 'sync-patient-1', name: 'Test record' }]))
    window.dispatchEvent(
      new CustomEvent('joshi-clinic-data-change', { detail: { storageKey } }),
    )
  })

  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toMatchObject({
    clinic_id: clinicId,
    collection: 'patients',
    record_key: 'sync-patient-1',
    data: { id: 'sync-patient-1', name: 'Test record' },
  })
})

test('keeps clinic screens locked when cloud records cannot be loaded', async ({
  page,
}) => {
  await mockAuthAndMembership(page)
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        code: '500',
        message: 'Database unavailable',
        details: null,
        hint: null,
      }),
    })
  })

  await signIn(page)

  await expect(
    page.getByRole('heading', { name: 'Cloud data is unavailable' }),
  ).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Database unavailable')
  await expect(page.getByText('Here is your clinic overview.')).not.toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry cloud connection' })).toBeVisible()
})

test('syncs cancellation waitlist entries to the clinic-scoped collection', async ({
  page,
}) => {
  let waitlistWrite: Record<string, unknown> | null = null
  await mockAuthAndMembership(page)
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: [] })
      return
    }

    if (route.request().method() === 'POST') {
      waitlistWrite = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill({ status: 201, json: [] })
      return
    }

    await route.fulfill({ status: 204 })
  })

  await signIn(page)
  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
  await page.evaluate(() => {
    localStorage.setItem(
      'joshi-dental-clinic-appointment-waitlist',
      JSON.stringify([{
        id: 'waitlist-entry-1',
        patientId: 'patient-1',
        patientName: 'Test patient',
        preferredDate: '',
        timePreference: 'Any time',
        reason: '',
        status: 'Waiting',
        createdAt: new Date().toISOString(),
      }]),
    )
    window.dispatchEvent(
      new CustomEvent('joshi-clinic-data-change', {
        detail: { storageKey: 'joshi-dental-clinic-appointment-waitlist' },
      }),
    )
  })

  await expect.poll(() => waitlistWrite).not.toBeNull()
  expect(waitlistWrite).toMatchObject({
    clinic_id: clinicId,
    collection: 'appointment_waitlist',
    record_key: 'waitlist-entry-1',
    data: { id: 'waitlist-entry-1', patientId: 'patient-1' },
  })
})

test('requires a one-time clinic name even when an existing clinic already has a name', async ({
  page,
}) => {
  let clinicName = 'Existing clinic name'
  let clinicNameSetupComplete = false
  let nameRequest: Record<string, unknown> | null = null
  await mockAuthAndMembership(page)
  await page.route('**/rest/v1/clinics**', async (route) => {
    await route.fulfill({
      json: {
        id: clinicId,
        name: clinicName,
        clinic_name_setup_complete: clinicNameSetupComplete,
      },
    })
  })
  await page.route('**/rest/v1/rpc/set_my_clinic_name', async (route) => {
    nameRequest = route.request().postDataJSON() as Record<string, unknown>
    clinicName = String(nameRequest.p_name)
    clinicNameSetupComplete = true
    await route.fulfill({ json: null })
  })
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    await route.fulfill({ json: [] })
  })

  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Name your clinic' })).toBeVisible()
  await expect(page.getByText('Here is your clinic overview.')).not.toBeVisible()
  await page.getByLabel('Clinic name').fill('Bright Smile Dental Clinic')
  await page.getByRole('button', { name: 'Save name and enter clinic' }).click()

  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
  expect(nameRequest).toEqual({ p_name: 'Bright Smile Dental Clinic' })
  await page.reload()
  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Name your clinic' })).toHaveCount(0)
  await expect(
    page.locator('header').getByText('Bright Smile Dental Clinic', { exact: true }),
  ).toBeVisible()
})
