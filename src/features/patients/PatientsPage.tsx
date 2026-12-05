import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { requestClinicRecordDeletion } from '../../lib/clinicDeletionRequests'
import { jsPDF } from 'jspdf'
import type { ClinicRole } from '../../lib/clinicAuthTypes'
import { persistClinicData } from '../../lib/clinicDataStorage'
import { getWhatsAppUrl } from '../../lib/whatsapp'

type Patient = {
  id: string
  patientNumber?: string
  name: string
  age: string
  dateOfBirth?: string
  phone: string
  email: string
  gender: string
  emergencyContact: string
  bloodGroup: string
  allergies?: string
  medicalNotes?: string

  onExamination: string
  treatmentAdvised: string
  futureCharges: string
  prescription: string
  xrayNotes: string
  rvgImage?: string

  address: string
  createdAt: string
}

type PatientAppointment = {
  id: string
  patientId: string
  patientName: string
  date: string
  time: string
  status:
    | 'Scheduled'
    | 'Under treatment'
    | 'Completed'
    | 'Cancelled'
    | 'No show'
}

const STORAGE_KEY = 'joshi-dental-clinic-patients'
const APPOINTMENTS_STORAGE_KEY =
  'joshi-dental-clinic-appointments'


const MAX_NAME_LENGTH = 200
const MAX_AGE_LENGTH = 3
const MAX_EMAIL_LENGTH = 254
const MAX_EXAMINATION_LENGTH = 5000
const MAX_TREATMENT_LENGTH = 5000
const MAX_FUTURE_CHARGES_LENGTH = 2000
const MAX_PRESCRIPTION_LENGTH = 5000
const MAX_XRAY_LENGTH = 5000
const MAX_ADDRESS_LENGTH = 1000

const LINKED_RECORD_KEYS = [
  APPOINTMENTS_STORAGE_KEY,
  'joshi-dental-clinic-treatments',
  'joshi-dental-clinic-invoices',
]

const emptyPatient = {
  name: '',
  age: '',
  dateOfBirth: '',
  phone: '',
  email: '',
  gender: '',
  emergencyContact: '',
  bloodGroup: '',

  onExamination: '',
  treatmentAdvised: '',
  futureCharges: '',
  prescription: '',
  xrayNotes: '',
  rvgImage: '',

  address: '',
}

type PatientField = keyof typeof emptyPatient

type FieldErrors = Partial<Record<PatientField, string>>

type TouchedFields = Partial<
  Record<PatientField, boolean>
>

function loadPatients(): Patient[] {
  const saved = localStorage.getItem(STORAGE_KEY)

  if (!saved) return []

  try {
    const parsed = JSON.parse(saved)

    if (!Array.isArray(parsed)) return []

    const seenIds = new Set<string>()
    const patients: Patient[] = []

    for (const value of parsed) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        continue
      }

      const record = value as Record<string, unknown>
      const stringFields = [
        'id',
        'patientNumber',
        'name',
        'age',
        'dateOfBirth',
        'phone',
        'email',
        'gender',
        'emergencyContact',
        'bloodGroup',
        'allergies',
        'medicalNotes',
        'onExamination',
        'treatmentAdvised',
        'futureCharges',
        'prescription',
        'xrayNotes',
        'rvgImage',
        'address',
        'createdAt',
      ]

      if (
        stringFields.some(
          (field) =>
            record[field] !== undefined &&
            typeof record[field] !== 'string',
        ) ||
        typeof record.id !== 'string' ||
        !record.id.trim() ||
        typeof record.name !== 'string' ||
        !record.name.trim()
      ) {
        continue
      }

      const id = record.id
      if (seenIds.has(id)) continue
      seenIds.add(id)

      const dateOfBirth =
        typeof record.dateOfBirth === 'string'
          ? record.dateOfBirth
          : undefined
      const age =
        typeof record.age === 'string' && record.age
          ? record.age
          : dateOfBirth
            ? calculateAge(dateOfBirth)
            : ''

      patients.push({
        id,
        ...(typeof record.patientNumber === 'string'
          ? { patientNumber: record.patientNumber }
          : {}),
        name: record.name,
        age,
        ...(dateOfBirth ? { dateOfBirth } : {}),
        phone: stringValue(record.phone),
        email: stringValue(record.email),
        gender: stringValue(record.gender),
        emergencyContact: stringValue(record.emergencyContact),
        bloodGroup: stringValue(record.bloodGroup),
        allergies: stringValue(record.allergies),
        medicalNotes: stringValue(record.medicalNotes),
        onExamination: stringValue(record.onExamination),
        treatmentAdvised: stringValue(record.treatmentAdvised),
        futureCharges: stringValue(record.futureCharges),
        prescription: stringValue(record.prescription),
        xrayNotes: stringValue(record.xrayNotes),
        ...(typeof record.rvgImage === 'string'
          ? { rvgImage: record.rvgImage }
          : {}),
        address: stringValue(record.address),
        createdAt: stringValue(record.createdAt),
      })
    }

    return patients
  } catch {
    return []
  }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function calculateAge(dateOfBirth: string): string {
  if (!isValidDateString(dateOfBirth)) return ''

  const [year, month, day] = dateOfBirth.split('-').map(Number)
  const today = new Date()
  let age = today.getFullYear() - year

  if (
    today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day)
  ) {
    age -= 1
  }

  return age >= 0 && age <= 120 ? String(age) : ''
}

function isAppointmentStatus(
  value: unknown,
): value is PatientAppointment['status'] {
  return (
    value === 'Scheduled' ||
    value === 'Under treatment' ||
    value === 'Completed' ||
    value === 'Cancelled' ||
    value === 'No show'
  )
}

function isValidDateString(
  value: unknown,
): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false
  }

  const [year, month, day] = value
    .split('-')
    .map(Number)

  const date = new Date(
    year,
    month - 1,
    day,
  )

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

function isValidTimeString(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
  )
}

function generatePatientNumber(patients: Patient[]) {
  const today = new Date()
  const year = String(today.getFullYear()).slice(-2)
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  const datePrefix = `${year}${month}${day}`

  const serials = patients
    .map((patient) => patient.patientNumber)
    .filter(
      (patientNumber): patientNumber is string =>
        typeof patientNumber === 'string' &&
        patientNumber.startsWith(`${datePrefix}-`),
    )
    .map((patientNumber) =>
      Number(patientNumber.slice(datePrefix.length + 1)),
    )
    .filter((serial) => Number.isInteger(serial) && serial > 0)

  const nextSerial = serials.length > 0 ? Math.max(...serials) + 1 : 1

  return `${datePrefix}-${String(nextSerial).padStart(2, '0')}`
}

function loadAppointments(): PatientAppointment[] {
  const savedAppointments =
    localStorage.getItem(
      APPOINTMENTS_STORAGE_KEY,
    )

  if (!savedAppointments) return []

  try {
    const parsed = JSON.parse(savedAppointments)

    if (!Array.isArray(parsed)) return []

    const seenIds = new Set<string>()

    return parsed.filter(
      (appointment): appointment is PatientAppointment => {
        if (
          !appointment ||
          typeof appointment !== 'object'
        ) {
          return false
        }

        const record =
          appointment as Partial<PatientAppointment>

        if (
          typeof record.id !== 'string' ||
          !record.id.trim()
        ) {
          return false
        }

        if (
          typeof record.patientId !== 'string' ||
          !record.patientId.trim()
        ) {
          return false
        }

        if (
          typeof record.patientName !== 'string'
        ) {
          return false
        }

        if (!isValidDateString(record.date)) {
          return false
        }

        if (!isValidTimeString(record.time)) {
          return false
        }

        if (
          !isAppointmentStatus(record.status)
        ) {
          return false
        }

        if (seenIds.has(record.id)) {
          return false
        }

        seenIds.add(record.id)

        return true
      },
    )
  } catch {
    return []
  }
}

function updateLinkedPatientNames(
  patientId: string,
  name: string,
) {
  LINKED_RECORD_KEYS.forEach((key) => {
    try {
      const saved = localStorage.getItem(key)

      if (!saved) return

      const records = JSON.parse(saved)

      if (!Array.isArray(records)) return

      persistClinicData(
        key,
        JSON.stringify(
          records.map((record) =>
            record?.patientId === patientId
              ? {
                  ...record,
                  patientName: name,
                }
              : record,
          ),
        ),
      )
    } catch {
      // Keep patient editing available if linked data is malformed.
    }
  })
}

function hasLinkedPatientRecords(
  patientId: string,
) {
  return getLinkedPatientRecords(patientId).length > 0
}

function getLinkedPatientRecords(patientId: string) {
  const sections = [
    { key: APPOINTMENTS_STORAGE_KEY, collection: 'appointments' },
    { key: 'joshi-dental-clinic-treatments', collection: 'treatments' },
    { key: 'joshi-dental-clinic-invoices', collection: 'invoices' },
  ] as const

  return sections.flatMap(({ key, collection }) => {
    try {
      const saved = localStorage.getItem(key)
      const records = saved
        ? JSON.parse(saved)
        : []
      if (!Array.isArray(records)) return []
      return records
        .filter((record) => record?.patientId === patientId && typeof record?.id === 'string')
        .map((record) => ({ collection, recordKey: record.id }))
    } catch {
      return []
    }
  })
}

function getToday() {
  const today = new Date()

  const year = today.getFullYear()

  const month = String(
    today.getMonth() + 1,
  ).padStart(2, '0')

  const day = String(
    today.getDate(),
  ).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    value.trim(),
  )
}

function formatDate(date: string) {
  return new Date(
    `${date}T00:00:00`,
  ).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function findExistingPatient(
  patients: Patient[],
  name: string,
  phone: string,
) {
  const normalizedName =
    name.trim().toLowerCase()

  const normalizedPhone =
    phone.trim()

  return patients.find(
    (patient) =>
        patient.name
          .trim()
          .toLowerCase() === normalizedName &&
        normalizedPhone !== '' &&
        patient.phone.trim() === normalizedPhone,
  )
}

function validateField(
  field: PatientField,
  value: string,
): string {
  const trimmed = value.trim()

  switch (field) {
    case 'name':
      if (!trimmed) {
        return 'Full name is required.'
      }

      if (value.length > MAX_NAME_LENGTH) {
        return `Name cannot exceed ${MAX_NAME_LENGTH} characters.`
      }

      if (
        !/^[\p{L}\p{M}\s.'-]*$/u.test(value)
      ) {
        return 'Name can contain letters, spaces, apostrophes, dots, and hyphens only.'
      }

      return ''

    case 'age':
      return ''

    case 'dateOfBirth':
      {
        if (!trimmed) return 'Date of birth is required.'

        if (!isValidDateString(trimmed)) {
          return 'Enter a valid date of birth.'
        }

        const today = new Date()
        const todayString = `${today.getFullYear()}-${String(
          today.getMonth() + 1,
        ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

        if (trimmed > todayString) {
          return 'Date of birth cannot be in the future.'
        }

        const [dobYear] = trimmed.split('-').map(Number)
        if (dobYear < 1900) {
          return 'Enter a valid date of birth.'
        }

        return ''
      }

    case 'phone':
      if (!trimmed) return ''

      if (!/^\d*$/.test(value)) {
        return 'Enter a valid mobile number; digits only.'
      }

      if (value.length !== 10) {
        return 'Enter a valid mobile number with exactly 10 digits.'
      }

      if (!/^[6-9]/.test(value)) {
        return 'Enter a valid mobile number starting with 6, 7, 8, or 9.'
      }

      return ''

    case 'email':
      if (!trimmed) return ''

      if (value.length > MAX_EMAIL_LENGTH) {
        return `Email cannot exceed ${MAX_EMAIL_LENGTH} characters.`
      }

      if (!isValidEmail(value)) {
        return 'Enter a valid email address.'
      }

      return ''

    case 'gender':
      return trimmed
        ? ''
        : 'Please select a gender.'

    case 'emergencyContact':
      if (!trimmed) return ''

      if (!/^\d*$/.test(value)) {
        return 'Emergency contact can contain digits only.'
      }

      if (value.length !== 10) {
        return 'Emergency contact must contain exactly 10 digits.'
      }

      if (!/^[6-9]/.test(value)) {
        return 'Emergency contact must start with 6, 7, 8, or 9.'
      }

      return ''

    case 'bloodGroup':
      return ''

    case 'onExamination':
      if (
        value.length >
        MAX_EXAMINATION_LENGTH
      ) {
        return `On examination cannot exceed ${MAX_EXAMINATION_LENGTH} characters.`
      }

      return ''

    case 'treatmentAdvised':
      if (
        value.length >
        MAX_TREATMENT_LENGTH
      ) {
        return `Treatment advised cannot exceed ${MAX_TREATMENT_LENGTH} characters.`
      }

      return ''

    case 'futureCharges':
      if (
        value.length >
        MAX_FUTURE_CHARGES_LENGTH
      ) {
        return `Future charges cannot exceed ${MAX_FUTURE_CHARGES_LENGTH} characters.`
      }

      return ''

    case 'prescription':
      if (
        value.length >
        MAX_PRESCRIPTION_LENGTH
      ) {
        return `Prescription cannot exceed ${MAX_PRESCRIPTION_LENGTH} characters.`
      }

      return ''

    case 'xrayNotes':
      if (
        value.length >
        MAX_XRAY_LENGTH
      ) {
        return `X-ray / RVG notes cannot exceed ${MAX_XRAY_LENGTH} characters.`
      }

      return ''

    case 'rvgImage':
      return ''

    case 'address':
      if (
        value.length >
        MAX_ADDRESS_LENGTH
      ) {
        return `Address cannot exceed ${MAX_ADDRESS_LENGTH} characters.`
      }

      return ''

    default:
      return ''
  }
}

function sanitizePhone(
  phone: string,
) {
  const digits = phone.replace(/\D/g, '')

  if (digits.length === 10) {
    return `91${digits}`
  }

  if (
    digits.length === 12 &&
    digits.startsWith('91')
  ) {
    return digits
  }

  return ''
}

function imageDataUrlToImage(
  dataUrl: string,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()

    image.onload = () => resolve(image)

    image.onerror = () =>
      reject(
        new Error('Unable to load RVG image.'),
      )

    image.src = dataUrl
  })
}

async function createPatientPdf(
  patient: Patient,
  clinicName: string,
) {
  const pdf = new jsPDF()

  const left = 18

  let y = 20

  pdf.setFontSize(20)
  pdf.setFont('helvetica', 'bold')
  pdf.text(
    clinicName,
    left,
    y,
  )

  y += 10

  pdf.setFontSize(13)
  pdf.setFont('helvetica', 'normal')
  pdf.text(
    'Patient Clinical Report',
    left,
    y,
  )

  y += 12

  pdf.setDrawColor(210, 210, 210)

  pdf.line(
    left,
    y,
    192,
    y,
  )

  y += 10

  pdf.setFontSize(10)

  const addLine = (
    label: string,
    value: string,
  ) => {
    pdf.setFont('helvetica', 'bold')

    pdf.text(
      `${label}:`,
      left,
      y,
    )

    pdf.setFont('helvetica', 'normal')

    const lines = pdf.splitTextToSize(
      value || '—',
      145,
    )

    pdf.text(
      lines,
      55,
      y,
    )

    y +=
      Math.max(
        7,
        lines.length * 5,
      )
  }

  addLine(
    'Patient ID',
    patient.patientNumber ||
      'Not assigned',
  )

  addLine(
    'Name',
    patient.name,
  )

  addLine(
    'Age',
    patient.age ? `${patient.age} years` : 'Not recorded',
  )

  addLine(
    'Date of birth',
    patient.dateOfBirth || 'Not recorded',
  )

  addLine(
    'Gender',
    patient.gender,
  )

  addLine(
    'Mobile',
    patient.phone || 'Not provided',
  )

  addLine(
    'Email',
    patient.email || 'Not provided',
  )

  addLine(
    'Blood group',
    patient.bloodGroup || 'Not recorded',
  )

  addLine(
    'Emergency contact',
    patient.emergencyContact ||
      'Not provided',
  )

  y += 4

  const addSection = (
    title: string,
    value: string,
  ) => {
    if (!value.trim()) return

    if (y > 260) {
      pdf.addPage()
      y = 20
    }

    pdf.setFontSize(12)
    pdf.setFont('helvetica', 'bold')
    pdf.text(title, left, y)

    y += 7

    pdf.setFontSize(10)
    pdf.setFont('helvetica', 'normal')

    const lines = pdf.splitTextToSize(
      value,
      174,
    )

    pdf.text(
      lines,
      left,
      y,
    )

    y +=
      Math.max(
        9,
        lines.length * 5 + 4,
      )
  }

  addSection(
    'On examination',
    patient.onExamination,
  )

  addSection(
    'Allergies',
    patient.allergies || '',
  )

  addSection(
    'Previous medical notes',
    patient.medicalNotes || '',
  )

  addSection(
    'Treatment advised',
    patient.treatmentAdvised,
  )

  addSection(
    'Future charges',
    patient.futureCharges,
  )

  addSection(
    'Prescription',
    patient.prescription,
  )

  addSection(
    'X-ray / RVG notes',
    patient.xrayNotes,
  )

  if (patient.address.trim()) {
    addSection(
      'Address',
      patient.address,
    )
  }

  if (patient.rvgImage) {
    try {
      if (y > 175) {
        pdf.addPage()
        y = 20
      }

      const image =
        await imageDataUrlToImage(
          patient.rvgImage,
        )

      const maxWidth = 174
      const maxHeight = 105

      const ratio =
        image.width / image.height

      let width = maxWidth
      let height =
        width / ratio

      if (height > maxHeight) {
        height = maxHeight
        width =
          height * ratio
      }

      pdf.setFontSize(12)
      pdf.setFont('helvetica', 'bold')

      pdf.text(
        'Carestream RVG image',
        left,
        y,
      )

      y += 8

      pdf.addImage(
        patient.rvgImage,
        'JPEG',
        left,
        y,
        width,
        height,
      )
    } catch {
      // PDF remains usable if image cannot be embedded.
    }
  }

  pdf.setFontSize(8)
  pdf.setFont('helvetica', 'normal')

  pdf.text(
    `Generated on ${new Date().toLocaleString(
      'en-IN',
    )}`,
    left,
    287,
  )

  const safeName =
    patient.name
      .trim()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') ||
    'patient'

  const filename =
    `${safeName}-patient-report.pdf`

  pdf.save(filename)

  return filename
}

export function PatientsPage({
  role,
  demoMode = false,
  clinicName = 'Joshi Dental Clinic',
}: {
  role: ClinicRole | null
  demoMode?: boolean
  clinicName?: string
}) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const canDeletePatients = demoMode || role === 'admin'

  const [patients, setPatients] =
    useState<Patient[]>(loadPatients)

  const [appointments] =
    useState<PatientAppointment[]>(
      loadAppointments,
    )

  const [search, setSearch] =
    useState(() => {
      const patientId = searchParams.get('patientId')
      if (!patientId) return ''
      const patient = loadPatients().find((item) => item.id === patientId)
      return patient?.name ?? patientId
    })

  const [showForm, setShowForm] =
    useState(false)

  const [editingId, setEditingId] =
    useState<string | null>(null)

  const [newPatientId, setNewPatientId] =
    useState<string | null>(null)

  const [form, setForm] =
    useState(emptyPatient)

  const [formError, setFormError] =
    useState('')

  const [fieldErrors, setFieldErrors] =
    useState<FieldErrors>({})

  const [touched, setTouched] =
    useState<TouchedFields>({})

  const [selectedPatient, setSelectedPatient] =
    useState<Patient | null>(null)

  function savePatients(
    nextPatients: Patient[],
  ) {
    setPatients(nextPatients)

    persistClinicData(
      STORAGE_KEY,
      JSON.stringify(nextPatients),
    )
  }

  function updateField(
    field: PatientField,
    value: string,
  ) {
    let nextValue = value

    if (field === 'name') {
      const hadInvalidCharacters =
        /[^\p{L}\p{M}\s.'-]/u.test(
          value,
        )

      nextValue = value.replace(
        /[^\p{L}\p{M}\s.'-]/gu,
        '',
      )

      if (hadInvalidCharacters) {
        setFieldErrors((current) => ({
          ...current,
          name:
            'Name can contain letters, spaces, apostrophes, dots, and hyphens only.',
        }))
      }
    }

    if (
      field === 'age'
    ) {
      nextValue =
        value
          .replace(/\D/g, '')
          .slice(
            0,
            MAX_AGE_LENGTH,
          )
    }

    if (
      field === 'email' &&
      value.length >
        MAX_EMAIL_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_EMAIL_LENGTH,
        )
    }

    if (
      field ===
        'onExamination' &&
      value.length >
        MAX_EXAMINATION_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_EXAMINATION_LENGTH,
        )
    }

    if (
      field ===
        'treatmentAdvised' &&
      value.length >
        MAX_TREATMENT_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_TREATMENT_LENGTH,
        )
    }

    if (
      field ===
        'futureCharges' &&
      value.length >
        MAX_FUTURE_CHARGES_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_FUTURE_CHARGES_LENGTH,
        )
    }

    if (
      field ===
        'prescription' &&
      value.length >
        MAX_PRESCRIPTION_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_PRESCRIPTION_LENGTH,
        )
    }

    if (
      field ===
        'xrayNotes' &&
      value.length >
        MAX_XRAY_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_XRAY_LENGTH,
        )
    }

    if (
      field === 'address' &&
      value.length >
        MAX_ADDRESS_LENGTH
    ) {
      nextValue =
        value.slice(
          0,
          MAX_ADDRESS_LENGTH,
        )
    }

    setForm((current) => ({
      ...current,
      [field]: nextValue,
    }))

    if (
      touched[field] ||
      nextValue !== value
    ) {
      setFieldErrors(
        (current) => {
          const nextError =
            validateField(
              field,
              nextValue,
            )

          if (!nextError) {
            const next = {
              ...current,
            }

            delete next[field]

            return next
          }

          return {
            ...current,
            [field]: nextError,
          }
        },
      )
    }

    setFormError('')
  }

  function handleFieldBlur(
    field: PatientField,
  ) {
    setTouched((current) => ({
      ...current,
      [field]: true,
    }))

    const error =
      validateField(
        field,
        form[field],
      )

    setFieldErrors(
      (current) => {
        if (!error) {
          const next = {
            ...current,
          }

          delete next[field]

          return next
        }

        return {
          ...current,
          [field]: error,
        }
      },
    )
  }

  function validateAllFields() {
    const nextErrors: FieldErrors =
      {}

    ;(
      Object.keys(
        emptyPatient,
      ) as PatientField[]
    ).forEach((field) => {
      if (field === 'rvgImage') {
        return
      }

      const error =
        validateField(
          field,
          form[field],
        )

      if (error) {
        nextErrors[field] =
          error
      }
    })

    setTouched(
      Object.keys(
        emptyPatient,
      ).reduce(
        (result, field) => ({
          ...result,
          [field]: true,
        }),
        {} as TouchedFields,
      ),
    )

    setFieldErrors(
      nextErrors,
    )

    return nextErrors
  }

  function normalizedFormData() {
    return {
      ...form,
      name: form.name.trim(),
      dateOfBirth: form.dateOfBirth.trim(),
      age: form.dateOfBirth
        ? calculateAge(form.dateOfBirth)
        : form.age.trim(),
      phone: form.phone.trim(),
      email:
        form.email
          .trim()
          .toLowerCase(),
      gender:
        form.gender.trim(),
      emergencyContact:
        form.emergencyContact.trim(),
      bloodGroup:
        form.bloodGroup.trim(),

      onExamination:
        form.onExamination.trim(),

      treatmentAdvised:
        form.treatmentAdvised.trim(),

      futureCharges:
        form.futureCharges.trim(),

      prescription:
        form.prescription.trim(),

      xrayNotes:
        form.xrayNotes.trim(),

      rvgImage:
        form.rvgImage || '',

      address:
        form.address.trim(),
    }
  }

  function handleSubmit(
    event: FormEvent,
  ) {
    event.preventDefault()

    const errors =
      validateAllFields()

    if (
      Object.keys(errors)
        .length > 0
    ) {
      setFormError(
        'Please correct the highlighted fields before saving.',
      )

      return
    }

    const normalized =
      normalizedFormData()

    if (editingId) {
      const updated =
        patients.map(
          (patient) =>
            patient.id ===
            editingId
              ? {
                  ...patient,
                  ...normalized,
                }
              : patient,
        )

      updateLinkedPatientNames(
        editingId,
        normalized.name,
      )

      savePatients(updated)

      closeForm()

      return
    }

    const existingPatient =
      findExistingPatient(
        patients,
        normalized.name,
        normalized.phone,
      )

    if (existingPatient) {
      setFormError(
        `This patient already exists as ${
          existingPatient.patientNumber ||
          'an existing patient record'
        }. Use the existing patient record instead of creating a duplicate.`,
      )

      return
    }

    const newPatient: Patient = {
      id: crypto.randomUUID(),
      patientNumber: generatePatientNumber(patients),
      ...normalized,
      createdAt:
        new Date().toISOString(),
    }

    savePatients([
      ...patients,
      newPatient,
    ])

    setNewPatientId(
      newPatient.id,
    )

    closeForm()
  }

  function startAddPatient() {
    setEditingId(null)
    setForm(emptyPatient)
    setFormError('')
    setFieldErrors({})
    setTouched({})
    setShowForm(true)
  }

  function startEditPatient(
    patient: Patient,
  ) {
    setEditingId(
      patient.id,
    )

    setForm({
      name: patient.name,
      age: patient.age,
      dateOfBirth: patient.dateOfBirth || '',
      phone: patient.phone,
      email: patient.email,
      gender: patient.gender,
      emergencyContact:
        patient.emergencyContact ||
        '',
      bloodGroup:
        patient.bloodGroup ||
        '',

      onExamination:
        patient.onExamination ||
        '',

      treatmentAdvised:
        patient.treatmentAdvised ||
        '',

      futureCharges:
        patient.futureCharges ||
        '',

      prescription:
        patient.prescription ||
        '',

      xrayNotes:
        patient.xrayNotes ||
        '',

      rvgImage:
        patient.rvgImage ||
        '',

      address:
        patient.address ||
        '',
    })

    setFormError('')
    setFieldErrors({})
    setTouched({})
    setShowForm(true)
  }

  function requestPatientDeletion(id: string) {
    const patient = patients.find((record) => record.id === id)
    if (!patient) return

    requestClinicRecordDeletion(navigate, {
      recordType: 'Patient record',
      recordId: patient.id,
      displayId: patient.patientNumber || patient.id,
      patientRecordKey: patient.id,
      collection: 'patients',
    })
  }

  function deletePatient(id: string) {
    if (!demoMode && role !== 'admin') {
      requestPatientDeletion(id)
      return
    }

    if (
      hasLinkedPatientRecords(
        id,
      )
    ) {
      const blockers = getLinkedPatientRecords(id)
      const nextBlocker =
        blockers.find((record) => record.collection === 'invoices') ??
        blockers.find((record) => record.collection === 'treatments') ??
        blockers[0]
      const sectionPath = {
        invoices: '/billing',
        treatments: '/treatments',
        appointments: '/appointments',
      }[nextBlocker.collection]
      const queryKey = {
        invoices: 'invoiceId',
        treatments: 'treatmentId',
        appointments: 'appointmentId',
      }[nextBlocker.collection]
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('patientId')
      nextParams.set(queryKey, nextBlocker.recordKey)
      window.alert(
        `This patient cannot be deleted while linked ${nextBlocker.collection} data remains. Opening the linked ${nextBlocker.collection} record for review.`,
      )
      navigate(`${sectionPath}?${nextParams.toString()}`)
      return
    }

    const confirmed =
      window.confirm(
        'Delete this patient record?',
      )

    if (!confirmed) return

    savePatients(
      patients.filter(
        (patient) =>
          patient.id !== id,
      ),
    )
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setForm(emptyPatient)
    setFormError('')
    setFieldErrors({})
    setTouched({})
  }

  function closeNewPatientPrompt() {
    setNewPatientId(null)
  }

  function getActiveAppointment(
    patientId: string,
  ) {
    const today =
      getToday()

    return appointments
      .filter(
        (appointment) =>
          appointment.patientId ===
            patientId &&
          (
            appointment.status ===
              'Scheduled' ||
            appointment.status ===
              'Under treatment'
          ) &&
          appointment.date >=
            today,
      )
      .sort(
        (a, b) =>
          `${a.date}${a.time}`.localeCompare(
            `${b.date}${b.time}`,
          ),
      )[0]
  }

  function getPreponementLink(
    patient: Patient,
    appointment: PatientAppointment,
  ) {
    const patientId =
      patient.patientNumber ||
      'your patient record'

    const message =
      `${clinicName}: Would an earlier appointment be convenient for you? ` +
      `Your current booking is ${formatDate(
        appointment.date,
      )} at ${appointment.time}. ` +
      'Please reply or contact the clinic if you are ready to reschedule. ' +
      `Patient ID: ${patientId}.`

    return getWhatsAppUrl(
      patient.phone,
      message,
    )
  }

  async function handleWhatsAppReport(patient: Patient) {
    const phone = sanitizePhone(patient.phone)

    if (!phone) return

    try {
      await createPatientPdf(patient, clinicName)

      const reportMessage =
        `${clinicName} patient report for ${patient.name}. ` +
        `Patient ID: ${patient.patientNumber || 'Not assigned'}. ` +
        `Please find attached PDF report of OPD.`

      const whatsappUrl =
        `https://wa.me/${phone}?text=${encodeURIComponent(reportMessage)}`

      window.open(
        whatsappUrl,
        '_blank',
        'noopener,noreferrer',
      )
    } catch {
      window.alert('Unable to prepare the WhatsApp report.')
    }
  }

  function openPatientDetails(patient: Patient) {
    setSelectedPatient(patient)
  }

  function closePatientDetails() {
    setSelectedPatient(null)
  }

  function handleRvgUpload(
    file: File | undefined,
  ) {
    if (!file) return

    if (
      !file.type.startsWith(
        'image/',
      )
    ) {
      setFormError(
        'Please select an image file for the Carestream RVG image.',
      )

      return
    }

    const reader =
      new FileReader()

    reader.onload = () => {
      const result =
        typeof reader.result ===
        'string'
          ? reader.result
          : ''

      setForm(
        (current) => ({
          ...current,
          rvgImage: result,
        }),
      )

      setFormError('')
    }

    reader.onerror = () => {
      setFormError(
        'Unable to read the selected RVG image.',
      )
    }

    reader.readAsDataURL(
      file,
    )
  }

  const filteredPatients =
    patients.filter(
      (patient) => {
        const query =
          search
            .trim()
            .toLowerCase()

        const phoneQuery =
          search.replace(
            /\D/g,
            '',
          )

        return (
          patient.name
            .toLowerCase()
            .includes(query) ||
          patient.email
            .toLowerCase()
            .includes(query) ||
          (
            phoneQuery.length >
              0 &&
            patient.phone
              .replace(
                /\D/g,
                '',
              )
              .includes(
                phoneQuery,
              )
          )
        )
      },
    )

  return (
    <section>
      <div>
        <p className="text-sm font-medium text-clinic-teal">
          Patient records
        </p>

        <h1 className="mt-1 font-display text-4xl font-semibold">
          Patients
        </h1>

        <p className="mt-2 text-sm text-clinic-ink/55">
          Search and manage patient records.
        </p>

        {!canDeletePatients && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Patient records can only be deleted from an admin account. Use
            “Request via Helpdesk” to ask an admin to review; submitting a
            request does not change patient data.
          </p>
        )}

        <div className="mt-6 rounded-2xl border border-clinic-line bg-white p-3 shadow-sm sm:p-4">
          <div className="mb-3 flex items-center justify-between px-1">
            <div className="text-xs font-semibold uppercase tracking-widest text-clinic-ink/45">
              Patient directory
            </div>

            <div className="rounded-full bg-clinic-paper px-2.5 py-1 text-xs font-medium text-clinic-teal">
              {patients.length}{' '}
              {patients.length ===
              1
                ? 'record'
                : 'records'}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              onClick={
                startAddPatient
              }
              className="order-first rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-clinic-teal/90 focus:outline-none focus:ring-2 focus:ring-clinic-teal focus:ring-offset-2 sm:shrink-0"
            >
              + New patient
            </button>

            <div className="relative min-w-0 flex-1">
              <input
                type="search"
                value={search}
                onChange={(
                  event,
                ) =>
                  setSearch(
                    event.target
                      .value,
                  )
                }
                placeholder="Search by name, mobile number or email..."
                aria-label="Search patients by name, mobile number or email"
                className="w-full rounded-xl border-2 border-clinic-teal/25 bg-clinic-paper px-4 py-4 text-sm text-clinic-ink outline-none transition placeholder:text-clinic-ink/45 focus:border-clinic-teal focus:ring-4 focus:ring-clinic-teal/15"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-clinic-line bg-white p-3 shadow-sm sm:p-5">
        {filteredPatients.length ===
        0 ? (
          <div className="rounded-xl border border-dashed border-clinic-teal/25 bg-clinic-paper px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clinic-teal text-lg font-semibold text-white">
              P
            </div>

            <div className="mt-4 font-display text-xl font-semibold">
              {search
                ? 'No patients found'
                : 'No patients yet'}
            </div>

            <p className="mt-2 text-sm text-clinic-ink/45">
              {search
                ? 'Try a different search.'
                : 'Add your first patient to begin.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-clinic-line text-xs uppercase tracking-wide text-clinic-ink/40">
                  <th className="px-3 py-3">
                    Patient ID
                  </th>

                  <th className="px-3 py-3">
                    Patient
                  </th>

                  <th className="px-3 py-3">
                    Age
                  </th>

                  <th className="px-3 py-3">
                    Mobile
                  </th>

                  <th className="px-3 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredPatients.map(
                  (patient) => {
                    const appointment =
                      getActiveAppointment(
                        patient.id,
                      )

                    const isFutureAppointment =
                      Boolean(
                        appointment &&
                          appointment.date >
                            getToday(),
                      )

                    return (
                      <tr
                        key={
                          patient.id
                        }
                        className="border-b border-clinic-line last:border-0"
                      >
                        <td className="px-3 py-4">
                          {patient.patientNumber ? (
                            <button
                              type="button"
                              onClick={() => openPatientDetails(patient)}
                              className="rounded-full bg-clinic-paper px-2.5 py-1 text-xs font-semibold text-clinic-teal hover:bg-clinic-teal/10"
                              title="View patient details"
                            >
                              {patient.patientNumber}
                            </button>
                          ) : (
                            <span className="text-xs text-clinic-ink/40">
                              Not assigned
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-4 font-medium">
                          <button
                            type="button"
                            onClick={() => openPatientDetails(patient)}
                            className="text-left font-semibold text-clinic-teal hover:underline"
                            title="View patient details"
                          >
                            {patient.name}
                          </button>
                        </td>

                        <td className="px-3 py-4 text-clinic-ink/60">
                          {
                            patient.age
                          }
                        </td>

                        <td className="px-3 py-4 text-clinic-ink/60">
                          {patient.phone ||
                            'Not provided'}
                        </td>

                        <td className="px-3 py-4 text-right">
                          <button
                            onClick={() =>
                              navigate(
                                `/appointments?patientId=${patient.id}`,
                              )
                            }
                            className="mr-3 text-sm font-medium text-clinic-teal hover:underline"
                          >
                            Book Appointment
                          </button>

                          {appointment ? (
                            <>
                              <button
                                onClick={() =>
                                  navigate(
                                    `/appointments?appointmentId=${appointment.id}`,
                                  )
                                }
                                className="mr-3 text-sm font-medium text-clinic-teal hover:underline"
                              >
                                View booking
                              </button>

                              {isFutureAppointment && (
                                <a
                                  href={getPreponementLink(
                                    patient,
                                    appointment,
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mr-3 text-sm font-medium text-clinic-clay hover:underline"
                                >
                                  Request earlier slot
                                </a>
                              )}
                            </>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => openPatientDetails(patient)}
                            className="mr-3 text-sm font-medium text-clinic-teal hover:underline"
                          >
                            Report
                          </button>

                          <button
                            onClick={() =>
                              startEditPatient(
                                patient,
                              )
                            }
                            className="mr-3 text-sm font-medium text-clinic-teal hover:underline"
                          >
                            Edit
                          </button>

                          {!canDeletePatients ? (
                            <button
                              type="button"
                              onClick={() => requestPatientDeletion(patient.id)}
                              className="text-sm font-medium text-clinic-teal hover:underline"
                            >
                              Request via Helpdesk
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => deletePatient(patient.id)}
                              className="text-sm font-medium text-clinic-clay hover:underline"
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  },
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {newPatientId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-clinic-teal/25 bg-white p-6 shadow-xl ring-4 ring-clinic-teal/10">
            <p className="text-xs font-semibold uppercase tracking-widest text-clinic-teal">
              Patient added successfully
            </p>

            <h2 className="mt-2 font-display text-2xl font-semibold text-clinic-ink">
              What would you like to do next?
            </h2>

            <p className="mt-3 text-sm leading-6 text-clinic-ink/55">
              The patient record has already
              been saved. You can continue
              with scheduling or finish the
              OPD registration.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  const patientId =
                    newPatientId

                  closeNewPatientPrompt()

                  navigate(
                    `/appointments?patientId=${patientId}`,
                  )
                }}
                className="rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white hover:bg-clinic-teal/90"
              >
                Continue for scheduling
              </button>

              <button
                type="button"
                onClick={() => {
                  const patientId =
                    newPatientId

                  closeNewPatientPrompt()

                  navigate(
                    `/billing?patientId=${patientId}`,
                  )
                }}
                className="rounded-xl border border-clinic-line px-4 py-3 text-sm font-semibold text-clinic-teal hover:bg-clinic-paper"
              >
                Finish OPD
              </button>

              <button
                type="button"
                onClick={closeNewPatientPrompt}
                className="rounded-xl border border-clinic-line px-4 py-3 text-sm font-semibold text-clinic-ink/70 hover:bg-clinic-paper"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPatient && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border-2 border-clinic-teal/30 bg-white p-6 shadow-2xl ring-4 ring-clinic-teal/10">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-clinic-teal">
                  Patient report
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-clinic-ink">
                  {selectedPatient.name}
                </h2>
                <p className="mt-1 text-sm text-clinic-ink/50">
                  Patient ID: {selectedPatient.patientNumber || 'Not assigned'}
                </p>
              </div>

              <button
                type="button"
                onClick={closePatientDetails}
                aria-label="Close patient report"
                className="text-xl text-clinic-ink/40 hover:text-clinic-ink"
              >
                ×
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <DetailItem
                label="Age"
                value={selectedPatient.age ? `${selectedPatient.age} years` : 'Not recorded'}
              />
              {selectedPatient.dateOfBirth && (
                <DetailItem label="Date of birth" value={selectedPatient.dateOfBirth} />
              )}
              <DetailItem label="Gender" value={selectedPatient.gender} />
              <DetailItem label="Mobile number" value={selectedPatient.phone || 'Not provided'} />
              <DetailItem label="Email" value={selectedPatient.email || 'Not provided'} />
              <DetailItem label="Emergency contact" value={selectedPatient.emergencyContact || 'Not provided'} />
              <DetailItem label="Blood group" value={selectedPatient.bloodGroup || 'Not recorded'} />
            </div>

            <div className="mt-5 space-y-4">
              <DetailSection title="On examination" value={selectedPatient.onExamination} />
              <DetailSection title="Allergies" value={selectedPatient.allergies || ''} />
              <DetailSection title="Previous medical notes" value={selectedPatient.medicalNotes || ''} />
              <DetailSection title="Treatment advised" value={selectedPatient.treatmentAdvised} />
              <DetailSection title="Future charges" value={selectedPatient.futureCharges} />
              <DetailSection title="Prescription" value={selectedPatient.prescription} />
              <DetailSection title="X-ray / RVG notes" value={selectedPatient.xrayNotes} />
              <DetailSection title="Address" value={selectedPatient.address} />
            </div>

            {selectedPatient.rvgImage && (
              <div className="mt-5 rounded-xl border border-clinic-line bg-clinic-paper p-4">
                <p className="text-sm font-semibold">Carestream RVG image</p>
                <img
                  src={selectedPatient.rvgImage}
                  alt="Carestream RVG"
                  className="mt-3 max-h-80 w-full rounded-xl border border-clinic-line bg-white object-contain"
                />
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-clinic-line pt-5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closePatientDetails}
                className="rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold text-clinic-ink/70 hover:bg-clinic-paper"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => createPatientPdf(selectedPatient, clinicName)}
                className="rounded-xl border border-clinic-teal px-5 py-3 text-sm font-semibold text-clinic-teal hover:bg-clinic-paper"
              >
                Download PDF
              </button>

              <button
                type="button"
                disabled={!sanitizePhone(selectedPatient.phone)}
                onClick={() => handleWhatsAppReport(selectedPatient)}
                className={`rounded-xl px-5 py-3 text-sm font-semibold text-white ${sanitizePhone(selectedPatient.phone) ? 'bg-green-600 hover:bg-green-700' : 'cursor-not-allowed bg-gray-300'}`}
                title={sanitizePhone(selectedPatient.phone) ? 'Generate PDF and open WhatsApp for this patient' : 'No mobile number available'}
              >
                WhatsApp report
              </button>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border-2 border-clinic-teal/35 bg-white p-6 shadow-xl ring-4 ring-clinic-teal/10">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-2xl font-semibold">
                  {editingId
                    ? 'Edit patient'
                    : 'Add patient'}
                </h2>

                <p className="mt-1 text-sm text-clinic-ink/50">
                  Enter patient registration and
                  clinical information.
                </p>
              </div>

              <button
                type="button"
                onClick={
                  closeForm
                }
                aria-label="Close patient form"
                className="text-xl text-clinic-ink/40 hover:text-clinic-ink"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={
                handleSubmit
              }
              className="mt-6 space-y-7"
            >
              <section>
                <h3 className="font-display text-lg font-semibold">
                  Patient information
                </h3>

                <div className="mt-4 grid gap-5 md:grid-cols-2">
                  <FormField
                    label="Full name"
                    value={
                      form.name
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'name',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'name',
                      )
                    }
                    error={
                      fieldErrors.name
                    }
                    touched={Boolean(
                      touched.name,
                    )}
                    required
                    placeholder="Enter full name"
                  />

                  <FormField
                    label="Date of birth"
                    value={
                      form.dateOfBirth
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'dateOfBirth',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'dateOfBirth',
                      )
                    }
                    error={
                      fieldErrors.dateOfBirth
                    }
                    touched={Boolean(
                      touched.dateOfBirth,
                    )}
                    required
                    type="date"
                    placeholder="Select date of birth"
                  />

                  <SelectField
                    label="Gender"
                    value={
                      form.gender
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'gender',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'gender',
                      )
                    }
                    error={
                      fieldErrors.gender
                    }
                    touched={Boolean(
                      touched.gender,
                    )}
                    required
                    options={[
                      [
                        'Female',
                        'Female',
                      ],
                      [
                        'Male',
                        'Male',
                      ],
                      [
                        'Other',
                        'Other',
                      ],
                      [
                        'Prefer not to say',
                        'Prefer not to say',
                      ],
                    ]}
                  />

                  <FormField
                    label="Mobile number"
                    value={
                      form.phone
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'phone',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'phone',
                      )
                    }
                    error={
                      fieldErrors.phone
                    }
                    touched={Boolean(
                      touched.phone,
                    )}
                    inputMode="numeric"
                    placeholder="Optional 10-digit mobile number"
                  />

                  <FormField
                    label="Email"
                    value={
                      form.email
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'email',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'email',
                      )
                    }
                    error={
                      fieldErrors.email
                    }
                    touched={Boolean(
                      touched.email,
                    )}
                    type="email"
                    inputMode="email"
                    maxLength={
                      MAX_EMAIL_LENGTH
                    }
                    placeholder="name@example.com"
                  />

                  <FormField
                    label="Emergency contact"
                    value={
                      form.emergencyContact
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'emergencyContact',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'emergencyContact',
                      )
                    }
                    error={
                      fieldErrors.emergencyContact
                    }
                    touched={Boolean(
                      touched.emergencyContact,
                    )}
                    inputMode="numeric"
                    placeholder="Optional 10-digit number"
                  />

                  <SelectField
                    label="Blood group"
                    value={
                      form.bloodGroup
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'bloodGroup',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'bloodGroup',
                      )
                    }
                    error={
                      fieldErrors.bloodGroup
                    }
                    touched={Boolean(
                      touched.bloodGroup,
                    )}
                    options={[
                      [
                        'A+',
                        'A+',
                      ],
                      [
                        'A-',
                        'A-',
                      ],
                      [
                        'B+',
                        'B+',
                      ],
                      [
                        'B-',
                        'B-',
                      ],
                      [
                        'AB+',
                        'AB+',
                      ],
                      [
                        'AB-',
                        'AB-',
                      ],
                      [
                        'O+',
                        'O+',
                      ],
                      [
                        'O-',
                        'O-',
                      ],
                    ]}
                  />
                </div>
              </section>

              <section>
                <div>
                  <h3 className="font-display text-lg font-semibold">
                    Clinical information
                  </h3>

                  <p className="mt-1 text-sm text-clinic-ink/50">
                    Record the clinical findings
                    provided by the doctor.
                  </p>
                </div>

                <div className="mt-4">
                  <TextAreaField
                    label="On examination"
                    value={
                      form.onExamination
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'onExamination',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'onExamination',
                      )
                    }
                    error={
                      fieldErrors.onExamination
                    }
                    touched={Boolean(
                      touched.onExamination,
                    )}
                    maxLength={
                      MAX_EXAMINATION_LENGTH
                    }
                    rows={6}
                    placeholder="Enter examination findings..."
                  />
                </div>
              </section>

              <section>
                <h3 className="font-display text-lg font-semibold">
                  Treatment plan
                </h3>

                <p className="mt-1 text-sm text-clinic-ink/50">
                  Record advised treatment and
                  expected future charges.
                </p>

                <div className="mt-4 grid gap-5 md:grid-cols-2">
                  <TextAreaField
                    label="Treatment advised"
                    value={
                      form.treatmentAdvised
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'treatmentAdvised',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'treatmentAdvised',
                      )
                    }
                    error={
                      fieldErrors.treatmentAdvised
                    }
                    touched={Boolean(
                      touched.treatmentAdvised,
                    )}
                    maxLength={
                      MAX_TREATMENT_LENGTH
                    }
                    rows={5}
                    placeholder="Record advised treatment..."
                  />

                  <TextAreaField
                    label="Future charges"
                    value={
                      form.futureCharges
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'futureCharges',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'futureCharges',
                      )
                    }
                    error={
                      fieldErrors.futureCharges
                    }
                    touched={Boolean(
                      touched.futureCharges,
                    )}
                    maxLength={
                      MAX_FUTURE_CHARGES_LENGTH
                    }
                    rows={5}
                    placeholder="Record expected future charges..."
                  />
                </div>
              </section>

              <section>
                <h3 className="font-display text-lg font-semibold">
                  Prescription
                </h3>

                <p className="mt-1 text-sm text-clinic-ink/50">
                  Record medicines and prescription
                  instructions.
                </p>

                <div className="mt-4">
                  <TextAreaField
                    label="Prescription"
                    value={
                      form.prescription
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'prescription',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'prescription',
                      )
                    }
                    error={
                      fieldErrors.prescription
                    }
                    touched={Boolean(
                      touched.prescription,
                    )}
                    maxLength={
                      MAX_PRESCRIPTION_LENGTH
                    }
                    rows={6}
                    placeholder="Enter prescription and instructions..."
                  />
                </div>
              </section>

              <section>
                <h3 className="font-display text-lg font-semibold">
                  X-ray / Dental RVG
                </h3>

                <p className="mt-1 text-sm text-clinic-ink/50">
                  Record dental RVG findings and
                  the related Carestream image/reference.
                </p>

                <div className="mt-4">
                  <TextAreaField
                    label="X-ray / RVG notes"
                    value={
                      form.xrayNotes
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'xrayNotes',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'xrayNotes',
                      )
                    }
                    error={
                      fieldErrors.xrayNotes
                    }
                    touched={Boolean(
                      touched.xrayNotes,
                    )}
                    maxLength={
                      MAX_XRAY_LENGTH
                    }
                    rows={5}
                    placeholder="Record X-ray / RVG findings..."
                  />

                  <div className="mt-5 rounded-xl border border-clinic-line bg-clinic-paper p-4">
                    <label className="text-sm font-medium">
                      Carestream RVG image
                    </label>

                    <p className="mt-1 text-xs leading-5 text-clinic-ink/50">
                      Use this for an exported
                      Carestream dental RVG image.
                      The actual RVG acquisition remains
                      handled by the Carestream imaging
                      software/device.
                    </p>

                    <input
                      type="file"
                      accept="image/*"
                      onChange={(
                        event,
                      ) =>
                        handleRvgUpload(
                          event
                            .target
                            .files?.[0],
                        )
                      }
                      className="mt-4 block w-full rounded-xl border border-clinic-line bg-white px-3 py-3 text-sm"
                    />

                    {form.rvgImage && (
                      <div className="mt-4">
                        <img
                          src={
                            form.rvgImage
                          }
                          alt="Carestream RVG preview"
                          className="max-h-72 rounded-xl border border-clinic-line object-contain"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            setForm(
                              (
                                current,
                              ) => ({
                                ...current,
                                rvgImage:
                                  '',
                              }),
                            )
                          }
                          className="mt-3 text-sm font-medium text-clinic-clay hover:underline"
                        >
                          Remove RVG image
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section>
                <h3 className="font-display text-lg font-semibold">
                  Additional information
                </h3>

                <p className="mt-1 text-sm text-clinic-ink/50">
                  Optional information kept at the
                  bottom of the registration form.
                </p>

                <div className="mt-4">
                  <TextAreaField
                    label="Address"
                    value={
                      form.address
                    }
                    onChange={(
                      value,
                    ) =>
                      updateField(
                        'address',
                        value,
                      )
                    }
                    onBlur={() =>
                      handleFieldBlur(
                        'address',
                      )
                    }
                    error={
                      fieldErrors.address
                    }
                    touched={Boolean(
                      touched.address,
                    )}
                    maxLength={
                      MAX_ADDRESS_LENGTH
                    }
                    rows={3}
                    placeholder="Enter patient address..."
                  />
                </div>
              </section>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {
                    formError
                  }
                </div>
              )}

              <div className="flex flex-col-reverse gap-3 border-t border-clinic-line pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={
                    closeForm
                  }
                  className="rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold text-clinic-ink/70 hover:bg-clinic-paper"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white hover:bg-clinic-teal/90"
                >
                  {editingId
                    ? 'Save changes'
                    : 'Add patient'}
                </button>

                {!editingId && (
                  <button
                    type="submit"
                    onClick={() => {
                      // The patient is saved first by the same submit handler.
                      // Scheduling is offered from the saved-patient confirmation.
                    }}
                    className="rounded-xl border border-clinic-teal px-5 py-3 text-sm font-semibold text-clinic-teal hover:bg-clinic-paper"
                  >
                    Continue for scheduling
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-clinic-line bg-clinic-paper p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-clinic-ink/40">
        {label}
      </p>
      <p className="mt-1.5 break-words text-sm font-medium text-clinic-ink">
        {value || 'Not provided'}
      </p>
    </div>
  )
}

function DetailSection({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-xl border border-clinic-line bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-clinic-ink">{title}</p>
        {!value.trim() && (
          <span className="text-xs text-clinic-ink/35">Not recorded</span>
        )}
      </div>
      {value.trim() && (
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-clinic-ink/65">
          {value}
        </p>
      )}
    </div>
  )
}

function FormField({
  label,
  value,
  onChange,
  onBlur,
  error,
  touched,
  type = 'text',
  required = false,
  inputMode,
  maxLength,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  error?: string
  touched: boolean
  type?: string
  required?: boolean
  inputMode?:
    | 'text'
    | 'numeric'
    | 'email'
    | 'tel'
  maxLength?: number
  placeholder?: string
}) {
  const showError =
    touched && Boolean(error)

  return (
    <div>
      <label className="text-sm font-medium">
        {label}

        {required && (
          <span className="ml-1 text-clinic-clay">
            *
          </span>
        )}
      </label>

      <input
        type={type}
        value={value}
        aria-label={label}
        onChange={(event) =>
          onChange(
            event.target.value,
          )
        }
        onBlur={onBlur}
        required={required}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={showError}
        className={`mt-2 w-full rounded-xl border bg-clinic-paper px-3 py-2.5 text-sm outline-none transition focus:border-clinic-teal ${
          showError
            ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-100'
            : 'border-clinic-line'
        }`}
      />

      {showError && (
        <p className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

function SelectField({
  label,
  value,
  onChange,
  onBlur,
  error,
  touched,
  required = false,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  error?: string
  touched: boolean
  required?: boolean
  options: Array<
    [string, string]
  >
}) {
  const showError =
    touched && Boolean(error)

  return (
    <div>
      <label className="text-sm font-medium">
        {label}

        {required && (
          <span className="ml-1 text-clinic-clay">
            *
          </span>
        )}
      </label>

      <select
        value={value}
        onChange={(event) =>
          onChange(
            event.target.value,
          )
        }
        onBlur={onBlur}
        required={required}
        aria-invalid={showError}
        className={`mt-2 w-full rounded-xl border bg-clinic-paper px-3 py-2.5 text-sm outline-none transition focus:border-clinic-teal ${
          showError
            ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-100'
            : 'border-clinic-line'
        }`}
      >
        <option value="">
          Select
        </option>

        {options.map(
          ([
            valueOption,
            labelOption,
          ]) => (
            <option
              key={
                valueOption
              }
              value={
                valueOption
              }
            >
              {
                labelOption
              }
            </option>
          ),
        )}
      </select>

      {showError && (
        <p className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

function TextAreaField({
  label,
  value,
  onChange,
  onBlur,
  error,
  touched,
  maxLength,
  rows,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  error?: string
  touched: boolean
  maxLength: number
  rows: number
  placeholder: string
}) {
  const showError =
    touched && Boolean(error)

  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">
          {label}
        </label>

        <span className="text-xs text-clinic-ink/40">
          {value.length}/
          {maxLength}
        </span>
      </div>

      <textarea
        rows={rows}
        value={value}
        onChange={(event) =>
          onChange(
            event.target.value,
          )
        }
        onBlur={onBlur}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={showError}
        className={`mt-2 w-full rounded-xl border bg-clinic-paper px-3 py-2.5 text-sm outline-none transition focus:border-clinic-teal ${
          showError
            ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-100'
            : 'border-clinic-line'
        }`}
      />

      {showError && (
        <p className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}