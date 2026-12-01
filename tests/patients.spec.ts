import { test, expect } from './fixtures'

test.beforeEach(async ({ gotoRoute }) => {
  await gotoRoute('patients')
})

test('patients page opens', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Patients' })).toBeVisible()

  await expect(
    page.getByPlaceholder(
      'Search by name, mobile number or email...',
    ),
  ).toBeVisible()

  await expect(
    page.getByRole('button', { name: '+ New patient' }),
  ).toBeVisible()
})

test('new patient form opens', async ({ page }) => {
  await page.getByRole('button', { name: '+ New patient' }).click()

  await expect(
    page.getByRole('heading', { name: 'Add patient' }),
  ).toBeVisible()

  await expect(
    page.getByText('Full name'),
  ).toBeVisible()

  await expect(
    page.getByText('Mobile number'),
  ).toBeVisible()

  await expect(
    page.getByText('Email'),
  ).toBeVisible()

  await expect(
    page.getByText('Date of birth'),
  ).toBeVisible()

  await expect(
    page.getByText('Gender'),
  ).toBeVisible()
})

test('patient deletion redirects to a linked invoice before other dependencies', async ({
  page,
}) => {
  const patientId = 'patient-with-linked-records'
  const invoiceId = 'invoice-blocking-patient-delete'
  const dialogs: string[] = []
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message())
    await dialog.accept()
  })

  await page.evaluate(({ patientId, invoiceId }) => {
    localStorage.setItem(
      'joshi-dental-clinic-patients',
      JSON.stringify([{ id: patientId, name: 'Linked Patient', phone: '', email: '' }]),
    )
    localStorage.setItem(
      'joshi-dental-clinic-appointments',
      JSON.stringify([{ id: 'linked-appointment', patientId }]),
    )
    localStorage.setItem(
      'joshi-dental-clinic-invoices',
      JSON.stringify([{ id: invoiceId, patientId }]),
    )
  }, { patientId, invoiceId })
  await page.reload()

  const patientRow = page.getByRole('row').filter({ hasText: 'Linked Patient' })
  await patientRow.getByRole('button', { name: 'Delete' }).click()

  await expect(page).toHaveURL(new RegExp(`#\\/billing\\?.*invoiceId=${invoiceId}`))
  expect(dialogs[0]).toContain('linked invoices')
})