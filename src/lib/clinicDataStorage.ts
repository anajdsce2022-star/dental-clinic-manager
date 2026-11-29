export const clinicDataChangeEvent = 'joshi-clinic-data-change'

export function persistClinicData(storageKey: string, serialized: string) {
  const previous = localStorage.getItem(storageKey)
  localStorage.setItem(storageKey, serialized)

  if (previous === serialized) return

  window.dispatchEvent(
    new CustomEvent(clinicDataChangeEvent, { detail: { storageKey } }),
  )
}
