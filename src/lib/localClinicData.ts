const clinicDataPrefix = 'joshi-dental-clinic-'

export function clearLocalClinicData() {
  const clinicDataKeys = Object.keys(localStorage).filter((key) =>
    key.startsWith(clinicDataPrefix),
  )

  clinicDataKeys.forEach((key) => localStorage.removeItem(key))
}
