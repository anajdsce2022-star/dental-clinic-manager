import { test, expect } from './fixtures'
import type { Page, Locator } from '@playwright/test'

const validPatient = {
  name: 'Validation Test Patient',
  phone: '9876543210',
  email: 'validation@example.com',
  dateOfBirth: '1990-05-12',
}

async function openPatientForm(page: Page) {
  await page.getByRole('button', { name: '+ New patient' }).click()
  return page.locator('form').last()
}

async function fillValidPatient(page: Page): Promise<Locator> {
  const form = await openPatientForm(page)
  await form.getByRole('textbox', { name: 'Full name' }).fill(validPatient.name)
  await form.getByRole('textbox', { name: 'Mobile number' }).fill(validPatient.phone)
  await form.getByRole('textbox', { name: 'Email' }).fill(validPatient.email)
  await form.locator('input[type="date"]').fill(validPatient.dateOfBirth)
  await form.locator('select').first().selectOption('Female')

  return form
}

test.beforeEach(async ({ resetClinicData, gotoRoute }) => {
  await resetClinicData()
  await gotoRoute('patients')
})

test('mobile number rejects invalid lengths', async ({ page }) => {
  const form = await fillValidPatient(page)
  const mobile = form.getByRole('textbox', { name: 'Mobile number' })

  await mobile.fill('987654321')
  await form.getByRole('button', { name: 'Add patient', exact: true }).click()

  await expect(page.getByText(/valid mobile number/i)).toBeVisible()

  await mobile.fill('98765432101')
  await form.getByRole('button', { name: 'Add patient', exact: true }).click()

  await expect(page.getByText(/valid mobile number/i)).toBeVisible()
})

test('mobile number rejects letters, e, symbols and decimal values', async ({ page }) => {
  const invalidValues = [
    '98765abc10',
    '98765e3210',
    '98765@3210',
    '98765.43210',
    '-9876543210',
  ]

  for (const value of invalidValues) {
    const form = await fillValidPatient(page)
    const mobile = form.getByRole('textbox', { name: 'Mobile number' })

    await mobile.fill(value)
    await form.getByRole('button', { name: 'Add patient', exact: true }).click()

    await expect(page.getByText(/valid mobile number/i)).toBeVisible()

    await page.getByRole('button', { name: 'Cancel' }).click()
  }
})

test('valid mobile number can be saved', async ({ page }) => {
  const form = await fillValidPatient(page)

  await form.getByRole('button', { name: 'Add patient', exact: true }).click()

  await expect(page.getByText(/patient added successfully/i)).toBeVisible()
})

test('email rejects malformed values', async ({ page }) => {
  const invalidEmails = [
    'not-an-email',
    'test@',
    '@gmail.com',
    'testgmail.com',
    'test@@gmail.com',
    'test @gmail.com',
  ]

  for (const email of invalidEmails) {
    const form = await fillValidPatient(page)
    const emailInput = form.getByRole('textbox', { name: 'Email' })

    await emailInput.fill(email)
    await form.getByRole('button', { name: 'Add patient', exact: true }).click()

    await expect(page.getByText(/valid email/i)).toBeVisible()

    await page.getByRole('button', { name: 'Cancel' }).click()
  }
})

test('valid non-Gmail email can be saved', async ({ page }) => {
  const form = await fillValidPatient(page)

  await form.getByRole('textbox', { name: 'Email' }).fill('patient@clinic.org')

  await form.getByRole('button', { name: 'Add patient', exact: true }).click()

  await expect(page.getByText(/patient added successfully/i)).toBeVisible()
})

test('date of birth rejects future and unrealistic dates', async ({ page }) => {
  const invalidDates = [
    '2099-01-01',
    '0001-01-01',
  ]

  for (const date of invalidDates) {
    const form = await fillValidPatient(page)
    const dob = form.locator('input[type="date"]')

    await dob.fill(date)
    await form.getByRole('button', { name: 'Add patient', exact: true }).click()

    await expect(
      page.getByText(/date of birth.*future|valid date of birth/i),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Cancel' }).click()
  }
})