import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'

type Clinic = {
  id: string
  name: string
  created_at: string
}

type Membership = {
  clinic_id: string
  user_id: string
  role: 'admin' | 'doctor'
  is_active: boolean
}

type ClinicRecord = {
  clinic_id: string
  collection: string
  updated_at: string
  data: Record<string, unknown>
}

type Ticket = {
  clinic_id: string
  status: string
}

type AuditEntry = {
  id: number
  clinic_id: string
  collection: string
  action: string
  occurred_at: string
}

type DashboardData = {
  clinics: Clinic[]
  memberships: Membership[]
  records: ClinicRecord[]
  tickets: Ticket[]
  audit: AuditEntry[]
}

async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>,
) {
  const rows: T[] = []
  const pageSize = 1000

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1)
    if (error) throw error
    if (!data) throw new Error('The platform dashboard returned no page data.')
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
}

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
  return 'An unexpected platform dashboard error occurred.'
}

function formatCurrency(amount: number) {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export function PlatformAdminPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      const client = supabase
      if (!client) {
        setError('The platform dashboard requires a configured Supabase project.')
        setLoading(false)
        return
      }

      try {
        const [
          clinics,
          memberships,
          records,
          tickets,
          { data: audit, error: auditError },
        ] = await Promise.all([
          fetchAllPages<Clinic>(async (from, to) =>
            await client.from('clinics')
              .select('id, name, created_at')
              .order('created_at')
              .range(from, to)),
          fetchAllPages<Membership>(async (from, to) =>
            await client.from('clinic_members')
              .select('clinic_id, user_id, role, is_active')
              .range(from, to)),
          fetchAllPages<ClinicRecord>(async (from, to) =>
            await client.from('clinic_records')
              .select('clinic_id, collection, updated_at, data')
              .order('updated_at', { ascending: false })
              .range(from, to)),
          fetchAllPages<Ticket>(async (from, to) =>
            await client.from('support_tickets')
              .select('clinic_id, status')
              .range(from, to)),
          client
            .from('clinic_record_audit')
            .select('id, clinic_id, collection, action, occurred_at')
            .order('occurred_at', { ascending: false })
            .limit(10),
        ])

        if (auditError) throw auditError
        if (!active) return

        setData({
          clinics,
          memberships,
          records,
          tickets,
          audit: (audit ?? []) as AuditEntry[],
        })
      } catch (loadError) {
        if (active) setError(`Could not load platform data: ${getErrorMessage(loadError)}`)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadDashboard()
    return () => {
      active = false
    }
  }, [])

  const clinicSummaries = useMemo(() => {
    if (!data) return []

    return data.clinics.map((clinic) => {
      const clinicRecords = data.records.filter((record) => record.clinic_id === clinic.id)
      const invoices = clinicRecords.filter((record) => record.collection === 'invoices')
      const revenue = invoices.reduce(
        (total, invoice) => total + Number(invoice.data.amountPaid || 0),
        0,
      )

      return {
        clinic,
        accounts: data.memberships.filter(
          (membership) => membership.clinic_id === clinic.id && membership.is_active,
        ).length,
        patients: clinicRecords.filter((record) => record.collection === 'patients').length,
        appointments: clinicRecords.filter(
          (record) => record.collection === 'appointments',
        ).length,
        revenue,
        openTickets: data.tickets.filter(
          (ticket) => ticket.clinic_id === clinic.id && ticket.status !== 'resolved' &&
            ticket.status !== 'closed',
        ).length,
        lastUpdated: clinicRecords[0]?.updated_at ?? null,
      }
    })
  }, [data])

  const totals = useMemo(
    () => ({
      clinics: clinicSummaries.length,
      accounts: data?.memberships.filter((membership) => membership.is_active).length ?? 0,
      patients: clinicSummaries.reduce((total, clinic) => total + clinic.patients, 0),
      openTickets: clinicSummaries.reduce((total, clinic) => total + clinic.openTickets, 0),
      revenue: clinicSummaries.reduce((total, clinic) => total + clinic.revenue, 0),
    }),
    [clinicSummaries, data],
  )

  return (
    <section className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
            Platform administration
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold">Operations overview</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-clinic-ink/60">
            Tenant data stays scoped by clinic; cross-clinic views are available only to platform admins.
          </p>
        </div>
        <Link
          to="/helpdesk"
          className="rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white"
        >
          Open platform helpdesk
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" className="rounded-2xl border border-clinic-line bg-white p-6 text-sm">
          Loading platform analytics…
        </p>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="Clinics" value={String(totals.clinics)} />
            <MetricCard label="Active accounts" value={String(totals.accounts)} />
            <MetricCard label="Patients" value={String(totals.patients)} />
            <MetricCard label="Open support requests" value={String(totals.openTickets)} />
            <MetricCard label="Payments received (all time)" value={formatCurrency(totals.revenue)} />
          </div>

          <section className="overflow-hidden rounded-2xl border border-clinic-line bg-white">
            <div className="border-b border-clinic-line p-5">
              <h2 className="font-display text-2xl font-semibold">Clinic performance</h2>
              <p className="mt-1 text-sm text-clinic-ink/55">
                Open a clinic workspace to review a specific tenant’s records.
              </p>
            </div>
            {clinicSummaries.length === 0 ? (
              <p className="p-5 text-sm text-clinic-ink/60">No clinics found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-clinic-paper text-xs uppercase tracking-wide text-clinic-ink/55">
                    <tr>
                      <th className="px-5 py-3">Clinic</th>
                      <th className="px-5 py-3">Accounts</th>
                      <th className="px-5 py-3">Patients</th>
                      <th className="px-5 py-3">Appointments</th>
                      <th className="px-5 py-3">Received</th>
                      <th className="px-5 py-3">Open tickets</th>
                      <th className="px-5 py-3">Last activity</th>
                      <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-clinic-line">
                    {clinicSummaries.map((summary) => (
                      <tr key={summary.clinic.id}>
                        <td className="px-5 py-4 font-semibold">
                          {summary.clinic.name}
                          <span className="mt-1 block font-mono text-xs font-normal text-clinic-ink/45">
                            {summary.clinic.id.slice(0, 8)}
                          </span>
                        </td>
                        <td className="px-5 py-4">{summary.accounts}</td>
                        <td className="px-5 py-4">{summary.patients}</td>
                        <td className="px-5 py-4">{summary.appointments}</td>
                        <td className="px-5 py-4">{formatCurrency(summary.revenue)}</td>
                        <td className="px-5 py-4">{summary.openTickets}</td>
                        <td className="px-5 py-4 text-clinic-ink/60">
                          {summary.lastUpdated ? formatDate(summary.lastUpdated) : 'No records'}
                        </td>
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() => navigate(`/dashboard?clinicId=${encodeURIComponent(summary.clinic.id)}`)}
                            className="whitespace-nowrap font-semibold text-clinic-teal underline underline-offset-2"
                          >
                            Open workspace
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-clinic-line bg-white p-5">
            <h2 className="font-display text-2xl font-semibold">Recent record activity</h2>
            {data.audit.length === 0 ? (
              <p className="mt-3 text-sm text-clinic-ink/60">No recent changes recorded.</p>
            ) : (
              <ul className="mt-4 divide-y divide-clinic-line">
                {data.audit.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <span>
                      <strong>{entry.action}</strong> · {entry.collection}
                    </span>
                    <span className="text-clinic-ink/55">
                      {data.clinics.find((clinic) => clinic.id === entry.clinic_id)?.name ?? 'Unknown clinic'}
                      {' · '}{formatDate(entry.occurred_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </section>
  )
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-clinic-line bg-white p-5">
      <p className="text-sm text-clinic-ink/55">{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold">{value}</p>
    </article>
  )
}
