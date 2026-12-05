import { test, expect } from '@playwright/test'

const clinicId = '00000000-0000-4000-8000-000000000001'
const adminId = '11111111-1111-4111-8111-111111111111'
const doctorId = '22222222-2222-4222-8222-222222222222'
const ticketId = '33333333-3333-4333-8333-333333333333'
const patientId = '44444444-4444-4444-8444-444444444444'
const now = '2026-01-01T00:00:00.000Z'

const testPatient = {
  id: patientId,
  patientNumber: 'TEST-001',
  name: 'Helpdesk Test Patient',
  age: '30',
  dateOfBirth: '',
  phone: '',
  email: '',
  gender: '',
  emergencyContact: '',
  bloodGroup: '',
  allergies: '',
  medicalNotes: '',
  onExamination: '',
  treatmentAdvised: '',
  futureCharges: '',
  prescription: '',
  xrayNotes: '',
  address: '',
  createdAt: now,
}

function supportTicket(requesterId = doctorId, status = 'open') {
  return {
    id: ticketId,
    ticket_number: 1,
    clinic_id: clinicId,
    requester_id: requesterId,
    category: 'data_deletion',
    priority: 'normal',
    status,
    subject: 'Patient record deletion request',
    description: 'Please review this test patient record.',
    patient_record_key: patientId,
    created_at: now,
    updated_at: now,
  }
}

async function mockAuthAndMembership(
  page: import('@playwright/test').Page,
  role: 'admin' | 'doctor',
) {
  const userId = role === 'admin' ? adminId : doctorId
  const user = {
    id: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email: `${role}@example.com`,
    email_confirmed_at: now,
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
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

  await page.route('**/rest/v1/clinic_members**', async (route) => {
    await route.fulfill({ json: { clinic_id: clinicId, role } })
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

async function signIn(
  page: import('@playwright/test').Page,
  role: 'admin' | 'doctor',
) {
  await page.goto('/dental-clinic-manager/#/login')
  await page.getByLabel('Email').fill(`${role}@example.com`)
  await page.getByLabel('Password').fill('test-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Here is your clinic overview.')).toBeVisible()
}

test('doctor delete action opens a prefilled request without deleting the patient', async ({
  page,
}) => {
  let createdTicket: Record<string, unknown> | null = null
  let patientDeleteRequests = 0
  const dialogs: string[] = []
  const patientRow = {
    collection: 'patients',
    record_key: patientId,
    data: testPatient,
    created_at: now,
    updated_at: now,
  }

  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message())
    await dialog.dismiss()
  })

  await mockAuthAndMembership(page, 'doctor')
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    if (route.request().method() === 'DELETE') {
      patientDeleteRequests += 1
      await route.fulfill({ json: [] })
      return
    }
    await route.fulfill({ json: [patientRow] })
  })
  await page.route('**/rest/v1/support_tickets**', async (route) => {
    if (route.request().method() === 'POST') {
      createdTicket = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill({
        status: 201,
        json: {
          ...supportTicket(),
          ...createdTicket,
          requester_id: doctorId,
        },
      })
      return
    }
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_ticket_messages**', async (route) => {
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_ticket_activity**', async (route) => {
    await route.fulfill({ json: [] })
  })

  await signIn(page, 'doctor')
  await expect(
    page.getByText(
      'Cloud sync is on. Other devices load the latest changes when refreshed.',
    ),
  ).toBeVisible()
  await expect(page.getByText(/not production-validated/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Patients', exact: true }).click()
  await expect(
    page.getByText(/Patient records can only be deleted from an admin account/),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Delete', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Request via Helpdesk' }).click()

  await expect(page).toHaveURL(/#\/helpdesk$/)
  expect(dialogs).toEqual([])
  await expect(page.getByLabel('Subject')).toHaveValue(
    'Patient record deletion request',
  )
  await expect(page.getByText(patientId)).toBeVisible()
  await expect(page.getByLabel('Ticket status')).toHaveCount(0)
  await page.getByRole('button', { name: 'Submit ticket' }).click()

  await expect.poll(() => createdTicket).toMatchObject({
    category: 'data_deletion',
    patient_record_key: patientId,
    target_collection: 'patients',
    target_record_key: patientId,
  })
  expect(patientDeleteRequests).toBe(0)
})

test('doctor delete actions across clinic screens route to Helpdesk', async ({
  page,
}) => {
  const appointmentId = '55555555-5555-4555-8555-555555555555'
  const treatmentId = '66666666-6666-4666-8666-666666666666'
  const invoiceId = '77777777-7777-4777-8777-777777777777'
  const expenseId = '88888888-8888-4888-8888-888888888888'
  const localToday = new Date()
  const today = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, '0')}-${String(localToday.getDate()).padStart(2, '0')}`
  let clinicDeleteRequests = 0
  const dialogs: string[] = []
  const clinicRows = [
    {
      collection: 'patients',
      record_key: patientId,
      data: testPatient,
      created_at: now,
      updated_at: now,
    },
    {
      collection: 'appointments',
      record_key: appointmentId,
      data: {
        id: appointmentId,
        patientId,
        patientName: testPatient.name,
        date: today,
        time: '10:00',
        reason: 'Checkup',
        status: 'Scheduled',
        notes: '',
        requiredVisits: '1',
      },
      created_at: now,
      updated_at: now,
    },
    {
      collection: 'treatments',
      record_key: treatmentId,
      data: {
        id: treatmentId,
        patientId,
        patientName: testPatient.name,
        treatmentName: 'Checkup',
        tooth: '',
        cost: 100,
        status: 'Planned',
        plannedVisits: 1,
        completedVisits: 0,
      },
      created_at: now,
      updated_at: now,
    },
    {
      collection: 'invoices',
      record_key: invoiceId,
      data: {
        id: invoiceId,
        invoiceNumber: 'INV-TEST-001',
        patientId,
        patientName: testPatient.name,
        date: today,
        items: [{ id: 'item-1', description: 'Checkup', quantity: 1, amount: 100 }],
        discount: 0,
        total: 100,
        amountPaid: 0,
        paymentStatus: 'Unpaid',
        notes: '',
      },
      created_at: now,
      updated_at: now,
    },
    {
      collection: 'expenses',
      record_key: expenseId,
      data: {
        id: expenseId,
        date: today,
        category: 'Other',
        labName: 'Test lab',
        description: 'Test expense',
        serviceOrProduct: 'Test item',
        amount: 100,
        notes: '',
        createdAt: now,
      },
      created_at: now,
      updated_at: now,
    },
  ]

  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message())
    await dialog.dismiss()
  })

  await mockAuthAndMembership(page, 'doctor')
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    const method = route.request().method()
    if (method === 'DELETE') {
      clinicDeleteRequests += 1
      await route.fulfill({ status: 204 })
      return
    }
    if (method === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>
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
    if (method === 'PATCH') {
      await route.fulfill({
        json: {
          record_key: new URL(route.request().url()).searchParams.get('record_key'),
          created_at: now,
          updated_at: now,
        },
      })
      return
    }
    await route.fulfill({ json: clinicRows })
  })
  await page.route('**/rest/v1/support_tickets**', async (route) => {
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_ticket_messages**', async (route) => {
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_ticket_activity**', async (route) => {
    await route.fulfill({ json: [] })
  })

  await signIn(page, 'doctor')

  const deletionRequests = [
    { screen: 'Appointments', subject: 'Appointment deletion request' },
    { screen: 'Treatments', subject: 'Treatment deletion request' },
    { screen: 'Billing', subject: 'Invoice deletion request' },
    { screen: 'Clinic Expenses', subject: 'Expense record deletion request' },
  ]

  for (const request of deletionRequests) {
    await page.getByRole('link', { name: request.screen, exact: true }).click()
    await page.getByRole('button', { name: 'Request via Helpdesk' }).click()
    await expect(page).toHaveURL(/#\/helpdesk$/)
    await expect(page.getByLabel('Subject')).toHaveValue(request.subject)
  }

  expect(clinicDeleteRequests).toBe(0)
  expect(dialogs).toEqual([])
})

test('only admin users see ticket management controls', async ({ page }) => {
  let currentTicket = supportTicket(adminId)
  let updatedStatus = ''

  await mockAuthAndMembership(page, 'admin')
  await page.route('**/rest/v1/clinic_records**', async (route) => {
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_tickets**', async (route) => {
    if (route.request().method() === 'PATCH') {
      const changes = route.request().postDataJSON() as { status?: string }
      if (changes.status) {
        updatedStatus = changes.status
        currentTicket = { ...currentTicket, status: changes.status }
      }
      await route.fulfill({ json: { id: currentTicket.id } })
      return
    }
    await route.fulfill({ json: [currentTicket] })
  })
  await page.route('**/rest/v1/support_ticket_messages**', async (route) => {
    await route.fulfill({ json: [] })
  })
  await page.route('**/rest/v1/support_ticket_activity**', async (route) => {
    await route.fulfill({ json: [] })
  })

  await signIn(page, 'admin')
  await page.getByRole('link', { name: 'Helpdesk' }).click()

  const statusControl = page.getByLabel('Ticket status')
  await expect(statusControl).toBeVisible()
  await statusControl.selectOption('in_progress')
  await expect.poll(() => updatedStatus).toBe('in_progress')
})
