import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clinicDataChangeEvent } from './clinicDataStorage'
import { supabase } from './supabase'

const clinicDataPrefix = 'joshi-dental-clinic-'

type CollectionDefinition = {
  storageKey: string
  collection: string
  kind: 'records' | 'rules'
}

const collections: CollectionDefinition[] = [
  { storageKey: `${clinicDataPrefix}patients`, collection: 'patients', kind: 'records' },
  { storageKey: `${clinicDataPrefix}appointments`, collection: 'appointments', kind: 'records' },
  { storageKey: `${clinicDataPrefix}appointment-waitlist`, collection: 'appointment_waitlist', kind: 'records' },
  { storageKey: `${clinicDataPrefix}treatments`, collection: 'treatments', kind: 'records' },
  { storageKey: `${clinicDataPrefix}treatment-catalogue`, collection: 'treatment_catalogue', kind: 'records' },
  { storageKey: `${clinicDataPrefix}invoices`, collection: 'invoices', kind: 'records' },
  { storageKey: `${clinicDataPrefix}inventory`, collection: 'inventory', kind: 'records' },
  { storageKey: `${clinicDataPrefix}inventory-history`, collection: 'inventory_history', kind: 'records' },
  { storageKey: `${clinicDataPrefix}inventory-rules`, collection: 'inventory_rules', kind: 'rules' },
  { storageKey: `${clinicDataPrefix}inventory-catalogue`, collection: 'inventory_catalogue', kind: 'records' },
  { storageKey: `${clinicDataPrefix}expenses`, collection: 'expenses', kind: 'records' },
]

type ClinicRecordRow = {
  collection: string
  record_key: string
  data: Record<string, unknown>
  created_at: string
  updated_at: string
}

type SyncedRecord = {
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

type CollectionSnapshot = Map<string, Record<string, unknown>>

type SyncStatus =
  | { phase: 'loading' }
  | { phase: 'unavailable'; message: string }
  | { phase: 'synced' }
  | { phase: 'syncing' }
  | { phase: 'error'; message: string }

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  return 'An unexpected cloud sync error occurred.'
}

function parseSnapshot(definition: CollectionDefinition, serialized: string): CollectionSnapshot {
  const parsed: unknown = JSON.parse(serialized)

  if (definition.kind === 'rules') {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Inventory rules must be a JSON object.')
    }

    return new Map([['rules', { rules: parsed as Record<string, unknown> }]])
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`${definition.collection} must be a JSON array.`)
  }

  const records = new Map<string, Record<string, unknown>>()
  parsed.forEach((value, index) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`${definition.collection} item ${index + 1} is not a record.`)
    }

    const record = value as Record<string, unknown>
    const recordKey = record.id
    if (typeof recordKey !== 'string' || !recordKey.trim() || recordKey.length > 200) {
      throw new Error(`${definition.collection} item ${index + 1} has no valid ID.`)
    }
    if (records.has(recordKey)) {
      throw new Error(`${definition.collection} contains duplicate ID ${recordKey}.`)
    }

    records.set(recordKey, record)
  })

  return records
}

function storageValue(
  definition: CollectionDefinition,
  records: Map<string, SyncedRecord>,
) {
  if (definition.kind === 'rules') {
    return JSON.stringify(records.get('rules')?.data.rules ?? {})
  }

  return JSON.stringify(
    [...records.values()]
      .sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt) ||
        String(left.data.id).localeCompare(String(right.data.id)),
      )
      .map((record) => record.data),
  )
}

async function fetchAllClinicRecords(clinicId: string): Promise<ClinicRecordRow[]> {
  if (!supabase) throw new Error('Supabase is not configured.')

  const rows: ClinicRecordRow[] = []
  const pageSize = 1000

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('clinic_records')
      .select('collection, record_key, data, created_at, updated_at')
      .eq('clinic_id', clinicId)
      .order('collection')
      .order('created_at', { ascending: false })
      .order('record_key')
      .range(offset, offset + pageSize - 1)

    if (error) throw error
    rows.push(...(data as ClinicRecordRow[]))
    if (data.length < pageSize) return rows
  }
}

function buildSyncedRecords(
  definition: CollectionDefinition,
  rows: ClinicRecordRow[],
): Map<string, SyncedRecord> {
  const records = new Map<string, SyncedRecord>()

  rows
    .filter((row) => row.collection === definition.collection)
    .forEach((row) => {
      if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
        throw new Error(`Cloud ${definition.collection} record ${row.record_key} is invalid.`)
      }
      if (definition.kind === 'records' && row.data.id !== row.record_key) {
        throw new Error(`Cloud ${definition.collection} record ${row.record_key} has a mismatched ID.`)
      }
      if (records.has(row.record_key)) {
        throw new Error(`Cloud ${definition.collection} contains duplicate record IDs.`)
      }

      records.set(row.record_key, {
        data: row.data,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })
    })

  return records
}

async function syncCollection(
  clinicId: string,
  definition: CollectionDefinition,
  syncedRecords: Map<string, SyncedRecord>,
  nextValue: string,
) {
  if (!supabase) throw new Error('Supabase is not configured.')

  const nextRecords = parseSnapshot(definition, nextValue)

  for (const [recordKey, data] of nextRecords) {
    const previous = syncedRecords.get(recordKey)
    if (previous && JSON.stringify(previous.data) === JSON.stringify(data)) continue

    if (!previous) {
      const { data: inserted, error } = await supabase
        .from('clinic_records')
        .insert({
          clinic_id: clinicId,
          collection: definition.collection,
          record_key: recordKey,
          data,
        })
        .select('record_key, created_at, updated_at')
        .single()

      if (error) throw error
      syncedRecords.set(recordKey, {
        data,
        createdAt: inserted.created_at,
        updatedAt: inserted.updated_at,
      })
      continue
    }

    const { data: updated, error } = await supabase
      .from('clinic_records')
      .update({ data })
      .eq('clinic_id', clinicId)
      .eq('collection', definition.collection)
      .eq('record_key', recordKey)
      .eq('updated_at', previous.updatedAt)
      .select('record_key, created_at, updated_at')
      .maybeSingle()

    if (error) throw error
    if (!updated) {
      throw new Error(
        `Cloud record ${recordKey} changed elsewhere or your role cannot edit it. Your browser edit is unsynced; keep this page open and contact the clinic admin before refreshing.`,
      )
    }
    syncedRecords.set(recordKey, {
      data,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    })
  }

  for (const [recordKey, previous] of [...syncedRecords]) {
    if (nextRecords.has(recordKey)) continue

    const { data: deleted, error } = await supabase
      .from('clinic_records')
      .delete()
      .eq('clinic_id', clinicId)
      .eq('collection', definition.collection)
      .eq('record_key', recordKey)
      .eq('updated_at', previous.updatedAt)
      .select('record_key')
      .maybeSingle()

    if (error) throw error
    if (!deleted) {
      throw new Error(
        `Cloud record ${recordKey} could not be deleted. It may have changed elsewhere, or your role may not allow deletion. Your browser edit is unsynced; keep this page open and contact the clinic admin before refreshing.`,
      )
    }
    syncedRecords.delete(recordKey)
  }
}

export function ClinicDataSyncGate({
  clinicId,
  onSignOut,
  children,
}: {
  clinicId: string
  onSignOut: () => Promise<void>
  children: ReactNode
}) {
  const [status, setStatus] = useState<SyncStatus>({ phase: 'loading' })
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0)
  const retryPendingRef = useRef<() => void>(() => undefined)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    let active = true
    let handleChange: ((event: Event) => void) | undefined
    let retryPending: (() => void) | undefined

    async function bootstrap() {
      setStatus({ phase: 'loading' })
      try {
        const rows = await fetchAllClinicRecords(clinicId)
        if (!active) return

        const syncedByStorageKey = new Map<string, Map<string, SyncedRecord>>()
        const serializedByStorageKey = new Map<string, string>()

        collections.forEach((definition) => {
          const synced = buildSyncedRecords(definition, rows)
          const serialized = storageValue(definition, synced)
          syncedByStorageKey.set(definition.storageKey, synced)
          serializedByStorageKey.set(definition.storageKey, serialized)
        })

        Object.keys(localStorage)
          .filter((key) => key.startsWith(clinicDataPrefix))
          .forEach((key) => localStorage.removeItem(key))

        serializedByStorageKey.forEach((value, key) => localStorage.setItem(key, value))

        const pending = new Map<string, string>()
        const processing = new Set<string>()
        const definitionsByKey = new Map(
          collections.map((definition) => [definition.storageKey, definition]),
        )

        const flush = async (storageKey: string) => {
          if (!active || processing.has(storageKey)) return
          const definition = definitionsByKey.get(storageKey)
          if (!definition || !pending.has(storageKey)) return

          processing.add(storageKey)
          setStatus({ phase: 'syncing' })
          try {
            while (pending.has(storageKey)) {
              const nextValue = pending.get(storageKey) as string
              await syncCollection(
                clinicId,
                definition,
                syncedByStorageKey.get(storageKey) as Map<string, SyncedRecord>,
                nextValue,
              )
              if (pending.get(storageKey) === nextValue) pending.delete(storageKey)
            }

            if (active && pending.size === 0) setStatus({ phase: 'synced' })
          } catch (syncError) {
            if (active) {
              setStatus({ phase: 'error', message: getErrorMessage(syncError) })
            }
          } finally {
            processing.delete(storageKey)
          }
        }

        handleChange = (event: Event) => {
          const customEvent = event as CustomEvent<{ storageKey?: string }>
          const storageKey = customEvent.detail?.storageKey
          if (!storageKey || !definitionsByKey.has(storageKey)) return

          const nextValue = localStorage.getItem(storageKey)
          if (nextValue === null) {
            setStatus({
              phase: 'error',
              message: `Could not read the updated ${definitionsByKey.get(storageKey)?.collection} data from this browser.`,
            })
            return
          }

          pending.set(storageKey, nextValue)
          void flush(storageKey)
        }

        retryPending = () => {
          if (pending.size === 0) return
          setStatus({ phase: 'syncing' })
          pending.forEach((_value, storageKey) => void flush(storageKey))
        }
        retryPendingRef.current = retryPending
        window.addEventListener(clinicDataChangeEvent, handleChange)
        setStatus({ phase: 'synced' })
      } catch (bootstrapError) {
        if (active) setStatus({ phase: 'unavailable', message: getErrorMessage(bootstrapError) })
      }
    }

    void bootstrap()

    return () => {
      active = false
      if (handleChange) window.removeEventListener(clinicDataChangeEvent, handleChange)
      retryPendingRef.current = () => undefined
    }
  }, [bootstrapAttempt, clinicId])

  async function handleSignOut() {
    setSignOutError('')
    try {
      await onSignOut()
    } catch (error) {
      setSignOutError(getErrorMessage(error))
    }
  }

  if (status.phase === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-clinic-paper px-4 text-sm text-clinic-ink/60">
        Loading clinic records from secure cloud storage…
      </main>
    )
  }

  if (status.phase === 'unavailable') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-clinic-paper px-4">
        <section className="w-full max-w-lg rounded-3xl border border-clinic-line bg-white p-8 text-center shadow-xl">
          <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
            Joshi Dental Clinic
          </p>
          <h1 className="mt-3 font-display text-2xl font-semibold">Cloud data is unavailable</h1>
          <p role="alert" className="mt-4 text-sm leading-6 text-red-700">{status.message}</p>
          <p className="mt-3 text-sm leading-6 text-clinic-ink/65">
            Clinic screens remain locked until the cloud records can be loaded.
          </p>
          <button
            type="button"
            onClick={() => setBootstrapAttempt((attempt) => attempt + 1)}
            className="mt-6 rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white"
          >
            Retry cloud connection
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="ml-3 mt-6 rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold"
          >
            Sign out
          </button>
          {signOutError && <p role="alert" className="mt-4 text-sm text-red-700">{signOutError}</p>}
        </section>
      </main>
    )
  }

  return (
    <>
      <div className="border-b border-clinic-line bg-white px-4 py-2 text-center text-sm text-clinic-ink/60">
        Cloud sync is on. Other devices load the latest changes when refreshed.
      </div>
      {status.phase === 'syncing' && (
        <div role="status" className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-center text-sm text-sky-900">
          Saving clinic changes to secure cloud storage…
        </div>
      )}
      {status.phase === 'error' && (
        <div role="alert" className="flex flex-wrap items-center justify-center gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <span>Cloud sync failed: {status.message} Your browser changes are unsynced; keep this page open until they are resolved.</span>
          <button
            type="button"
            onClick={() => retryPendingRef.current()}
            className="font-semibold underline underline-offset-2"
          >
            Retry sync
          </button>
        </div>
      )}
      {children}
    </>
  )
}
