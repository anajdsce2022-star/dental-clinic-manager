export const clinicRecordSections = [
  { collection: 'patients', label: 'Patients', path: '/patients' },
  { collection: 'appointments', label: 'Appointments', path: '/appointments' },
  { collection: 'treatments', label: 'Treatments', path: '/treatments' },
  { collection: 'treatment_catalogue', label: 'Treatment catalogue', path: '/treatments' },
  { collection: 'invoices', label: 'Billing and invoices', path: '/billing' },
  { collection: 'inventory', label: 'Inventory', path: '/inventory' },
  { collection: 'inventory_history', label: 'Inventory history', path: '/inventory' },
  { collection: 'inventory_rules', label: 'Inventory rules', path: '/inventory' },
  { collection: 'inventory_catalogue', label: 'Inventory catalogue', path: '/inventory' },
  { collection: 'expenses', label: 'Clinic expenses', path: '/expenses' },
] as const

export type ClinicRecordCollection =
  (typeof clinicRecordSections)[number]['collection']

export function isClinicRecordCollection(
  value: unknown,
): value is ClinicRecordCollection {
  return clinicRecordSections.some((section) => section.collection === value)
}

export function getClinicRecordSection(collection: ClinicRecordCollection) {
  return clinicRecordSections.find((section) => section.collection === collection)
}
