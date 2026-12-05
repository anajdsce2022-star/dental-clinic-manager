import { useState, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppointmentsPage } from './features/appointment/appointment'
import { PatientsPage } from './features/patients/PatientsPage'
import { TreatmentsPage } from './features/treatments/TreatmentsPage'
import { BillingPage } from './features/billing/BillingPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { ExpensesPage } from './features/expenses/ExpensesPage'
import { LoginPage } from './features/auth/LoginPage'
import { PasswordResetPage } from './features/auth/PasswordResetPage'
import { ClinicNameSetupPage } from './features/auth/ClinicNameSetupPage'
import { HelpdeskPage } from './features/helpdesk/HelpdeskPage'
import { PlatformAdminPage } from './features/admin/PlatformAdminPage'
import { ClinicDataSyncGate } from './lib/clinicDataSync'
import type { ClinicRole } from './lib/clinicAuthTypes'
import { useClinicAuth } from './lib/useClinicAuth'
import { clearLocalClinicData } from './lib/localClinicData'
import { supabaseConfigured } from './lib/supabase'

function getGreeting() {
  const hour = new Date().getHours()

  if (hour >= 4 && hour < 12) return 'Good morning.'
  if (hour >= 12 && hour < 16) return 'Good afternoon.'
  if (hour >= 16 && hour < 20) return 'Good evening.'

  return 'Welcome back.'
}

function Dashboard({ clinicName }: { clinicName: string }) {
  const greeting = getGreeting()

  const today = new Date()
  const todayISO = `${today.getFullYear()}-${String(
    today.getMonth() + 1,
  ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

  type DashboardPatient = {
    id: string
    name: string
    phone: string
    createdAt: string
  }

  type DashboardAppointment = {
    id: string
    patientId: string
    patientName: string
    date: string
    time: string
    reason: string
    status: string
  }

  type DashboardInvoice = {
    id: string
    total: number
    amountPaid: number
    paymentStatus: string
  }

  type DashboardInventoryItem = {
    id: string
    name: string
    quantity: number
    minimumStock: number
    archivedAt?: string
  }

  function loadData<T>(key: string): T[] {
    try {
      const saved = localStorage.getItem(key)

      if (!saved) return []

      const parsed = JSON.parse(saved)

      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  const patients = loadData<DashboardPatient>(
    'joshi-dental-clinic-patients',
  )

  const appointments = loadData<DashboardAppointment>(
    'joshi-dental-clinic-appointments',
  )

  const invoices = loadData<DashboardInvoice>(
    'joshi-dental-clinic-invoices',
  )

  const inventory = loadData<DashboardInventoryItem>(
    'joshi-dental-clinic-inventory',
  )

  const todaysAppointments = appointments
    .filter(
      (appointment) =>
        appointment.date === todayISO &&
        appointment.status !== 'Cancelled',
    )
    .sort((a, b) => a.time.localeCompare(b.time))

  const outstandingPayments = invoices.reduce(
    (total, invoice) =>
      total +
      Math.max(
        0,
        Number(invoice.total || 0) -
          Number(invoice.amountPaid || 0),
      ),
    0,
  )

  const lowStockItems = inventory.filter(
    (item) =>
      !item.archivedAt &&
      item.quantity <= item.minimumStock,
  )

  const recentPatients = [...patients]
    .sort((a, b) =>
      (b.createdAt || '').localeCompare(
        a.createdAt || '',
      ),
    )
    .slice(0, 5)

  function formatCurrency(amount: number) {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`
  }

  function formatTime(time: string) {
    if (!time) return '—'

    const [hourString, minute] = time.split(':')
    const hour = Number(hourString)

    if (Number.isNaN(hour)) return time

    const period = hour >= 12 ? 'PM' : 'AM'
    const displayHour = hour % 12 || 12

    return `${displayHour}:${minute} ${period}`
  }

  function getStatusClass(status: string) {
    switch (status) {
      case 'Completed':
        return 'bg-clinic-success/10 text-clinic-success'

      case 'Under treatment':
        return 'bg-clinic-teal/10 text-clinic-teal'

      case 'Cancelled':
        return 'bg-red-50 text-red-700'

      case 'No show':
        return 'bg-orange-50 text-orange-700'

      default:
        return 'bg-clinic-paper text-clinic-ink/60'
    }
  }

  return (
    <section>
      <p className="text-sm font-medium text-clinic-teal">
        {clinicName}
      </p>

      <h1 className="mt-2 font-display text-4xl font-semibold text-clinic-ink">
        {greeting}
      </h1>

      <p className="mt-2 text-clinic-ink/55">
        Here is your clinic overview.
      </p>

      <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Today's appointments"
          value={String(todaysAppointments.length)}
          to="/appointments"
        />

        <StatCard
          title="Total patients"
          value={String(patients.length)}
          to="/patients"
        />

        <StatCard
          title="Outstanding payments"
          value={formatCurrency(outstandingPayments)}
          to="/billing"
        />

        <StatCard
          title="Low stock items"
          value={String(lowStockItems.length)}
          to="/inventory"
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Panel title="Today's appointments">
          {todaysAppointments.length === 0 ? (
            <EmptyState message="No appointments scheduled for today." />
          ) : (
            <div className="space-y-3">
              {todaysAppointments.map((appointment) => (
                <div
                  key={appointment.id}
                  className="flex flex-col gap-3 rounded-xl border border-clinic-line bg-clinic-paper p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-semibold">
                      {appointment.patientName}
                    </p>

                    <p className="mt-1 text-sm text-clinic-ink/50">
                      {formatTime(appointment.time)}
                      {appointment.reason
                        ? ` • ${appointment.reason}`
                        : ''}
                    </p>
                  </div>

                  <span
                    className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${getStatusClass(
                      appointment.status,
                    )}`}
                  >
                    {appointment.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Recent patients">
          {recentPatients.length === 0 ? (
            <EmptyState message="No patients have been registered yet." />
          ) : (
            <div className="space-y-3">
              {recentPatients.map((patient) => (
                <div
                  key={patient.id}
                  className="flex items-center justify-between rounded-xl border border-clinic-line bg-clinic-paper p-4"
                >
                  <div>
                    <p className="font-semibold">
                      {patient.name}
                    </p>

                    <p className="mt-1 text-sm text-clinic-ink/50">
                      {patient.phone}
                    </p>
                  </div>

                  <span className="text-xs text-clinic-ink/40">
                    Patient
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStatusCard
          title="Scheduled"
          value={
            todaysAppointments.filter(
              (item) => item.status === 'Scheduled',
            ).length
          }
          to="/appointments"
        />

        <DashboardStatusCard
          title="Under treatment"
          value={
            todaysAppointments.filter(
              (item) =>
                item.status === 'Under treatment',
            ).length
          }
          to="/treatments"
        />

        <DashboardStatusCard
          title="Completed"
          value={
            todaysAppointments.filter(
              (item) => item.status === 'Completed',
            ).length
          }
          to="/patients"
        />

        <DashboardStatusCard
          title="Inventory alerts"
          value={lowStockItems.length}
          to="/inventory"
        />
      </div>
    </section>
  )
}

function App() {
  const {
    loading,
    session,
    membership,
    error,
    demoMode,
    demoAuthenticated,
    setClinicName,
    signOut,
  } = useClinicAuth()
  const { pathname, search } = useLocation()
  const platformAdmin = session?.user.app_metadata.platform_admin === true
  const requestedClinicId = new URLSearchParams(search).get('clinicId')
  const isPasswordReset = new URLSearchParams(window.location.search).get(
    'password-reset',
  ) === '1'

  if (supabaseConfigured) {
    if (isPasswordReset) {
      if (loading) {
        return (
          <main className="flex min-h-screen items-center justify-center bg-clinic-paper text-sm text-clinic-ink/60">
            Checking password reset…
          </main>
        )
      }

      return <PasswordResetPage />
    }

    if (loading) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-clinic-paper text-sm text-clinic-ink/60">
          Checking clinic access…
        </main>
      )
    }

    if (!session) return <LoginPage />

    if (!membership) {
      return (
        <AccessMessage
          message={error ?? 'This account does not have an active clinic role.'}
          onSignOut={signOut}
        />
      )
    }

    if (platformAdmin && !requestedClinicId) {
      return (
        <PlatformAdminShell onSignOut={signOut}>
          <Routes>
            <Route path="/admin" element={<PlatformAdminPage />} />
            <Route path="/helpdesk" element={<HelpdeskPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </PlatformAdminShell>
      )
    }

    if (!platformAdmin && membership.clinicName === 'Private clinic') {
      return <ClinicNameSetupPage onComplete={setClinicName} />
    }

    return (
      <ClinicDataSyncGate
        clinicId={platformAdmin && requestedClinicId ? requestedClinicId : membership.clinicId}
        onSignOut={signOut}
      >
        <ClinicApp
          role={platformAdmin ? 'admin' : membership.role}
          platformAdmin={platformAdmin}
          clinicName={platformAdmin && requestedClinicId ? 'Clinic workspace' : membership.clinicName}
          onSignOut={signOut}
        />
      </ClinicDataSyncGate>
    )
  }

  if (!demoMode || !demoAuthenticated) return <LoginPage />

  if (pathname === '/login') {
    return <Navigate to="/dashboard" replace />
  }

  return <ClinicApp demoMode role={null} clinicName="Joshi Dental Clinic" onSignOut={signOut} />
}

function AccessMessage({
  message,
  onSignOut,
}: {
  message: string
  onSignOut: () => Promise<void>
}) {
  const [error, setError] = useState('')

  async function handleSignOut() {
    setError('')
    try {
      await onSignOut()
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : 'Could not sign out. Please try again.',
      )
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-clinic-paper px-4">
      <section className="w-full max-w-lg rounded-3xl border border-clinic-line bg-white p-8 text-center shadow-xl">
        <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
          Joshi Dental Clinic
        </p>
        <h1 className="mt-3 font-display text-2xl font-semibold">
          Secure access check
        </h1>
        <p className="mt-4 text-sm leading-6 text-clinic-ink/65">{message}</p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-6 rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold hover:bg-clinic-paper"
        >
          Sign out
        </button>
      </section>
    </main>
  )
}

function ClinicApp({
  demoMode = false,
  role,
  platformAdmin = false,
  clinicName,
  onSignOut,
}: {
  demoMode?: boolean
  role: ClinicRole | null
  platformAdmin?: boolean
  clinicName: string
  onSignOut?: () => Promise<void>
}) {
  return (
    <div className="min-h-screen bg-clinic-paper text-clinic-ink">
      <Sidebar role={role} platformAdmin={platformAdmin} clinicName={clinicName} />

      <main className="lg:pl-64">
        <Header clinicName={clinicName} demoMode={demoMode} onSignOut={onSignOut} />

        <MobileNavigation role={role} platformAdmin={platformAdmin} />

        <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">
          {demoMode && (
            <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Local demo only: data stays in this browser and does not sync.
              Do not enter real patient information.{' '}
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Permanently delete all clinic data stored by this local demo in this browser?',
                    )
                  ) {
                    clearLocalClinicData()
                    window.location.reload()
                  }
                }}
                className="font-semibold underline underline-offset-2"
              >
                Clear all local data
              </button>
            </div>
          )}
          <Routes>
            <Route
              path="/"
              element={<Navigate to="/dashboard" replace />}
            />

            <Route
              path="/dashboard"
              element={<Dashboard clinicName={clinicName} />}
            />

            <Route
              path="/patients"
              element={<PatientsPage role={role} demoMode={demoMode} clinicName={clinicName} />}
            />

            <Route
              path="/appointments"
              element={<AppointmentsPage role={role} demoMode={demoMode} clinicName={clinicName} />}
            />

            <Route
              path="/treatments"
              element={<TreatmentsPage role={role} demoMode={demoMode} clinicName={clinicName} />}
            />

            <Route
              path="/billing"
              element={<BillingPage role={role} demoMode={demoMode} clinicName={clinicName} />}
            />

            <Route
              path="/inventory"
              element={<InventoryPage />}
            />

            <Route
              path="/expenses"
              element={<ExpensesPage role={role} demoMode={demoMode} />}
            />

            <Route
              path="/reports"
              element={<ReportsPage clinicName={clinicName} />}
            />

            <Route
              path="/reports/patient/:patientId"
              element={<ReportsPage clinicName={clinicName} />}
            />

            <Route
              path="/helpdesk"
              element={role ? <HelpdeskPage /> : <Navigate to="/dashboard" replace />}
            />

            <Route
              path="*"
              element={<Navigate to="/dashboard" replace />}
            />
          </Routes>
        </div>
      </main>
    </div>
  )
}

function PlatformAdminShell({
  children,
  onSignOut,
}: {
  children: ReactNode
  onSignOut: () => Promise<void>
}) {
  const [signOutError, setSignOutError] = useState('')

  async function handleSignOut() {
    setSignOutError('')
    try {
      await onSignOut()
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
      )
    }
  }

  return (
    <div className="min-h-screen bg-clinic-paper text-clinic-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-clinic-line bg-white px-5 py-7 lg:block">
        <div className="mb-10">
          <div className="font-display text-xl font-semibold text-clinic-teal">
            PLATFORM ADMIN
          </div>
          <div className="mt-1 text-xs text-clinic-ink/45">Operations console</div>
        </div>
        <nav className="space-y-1">
          <NavigationItem to="/admin" label="Analytics overview" />
          <NavigationItem to="/helpdesk" label="Platform helpdesk" />
        </nav>
      </aside>
      <main className="lg:pl-64">
        <header className="flex h-16 items-center justify-between border-b border-clinic-line bg-white px-5 md:px-8">
          <div>
            <div className="text-xs text-clinic-ink/40">Secure administration</div>
            <div className="text-sm font-semibold">Platform operations</div>
          </div>
          <div className="flex items-center gap-3">
            {signOutError && <span role="alert" className="text-xs text-red-700">{signOutError}</span>}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="text-sm font-medium text-clinic-ink/65 hover:text-clinic-ink"
            >
              Sign out
            </button>
          </div>
        </header>
        <nav
          aria-label="Mobile platform navigation"
          className="flex gap-2 overflow-x-auto border-b border-clinic-line bg-white px-5 py-3 lg:hidden"
        >
          <NavigationItem to="/admin" label="Analytics overview" />
          <NavigationItem to="/helpdesk" label="Platform helpdesk" />
        </nav>
        <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">{children}</div>
      </main>
    </div>
  )
}

function Sidebar({
  role,
  platformAdmin,
  clinicName,
}: {
  role: ClinicRole | null
  platformAdmin: boolean
  clinicName: string
}) {
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-clinic-line bg-white px-5 py-7 lg:block">
      <div className="mb-10">
        <div className="font-display text-xl font-semibold text-clinic-teal">
          {clinicName}
        </div>

        <div className="mt-1 text-xs text-clinic-ink/45">
          Clinic Manager
        </div>
      </div>

      <nav className="space-y-1">
        {platformAdmin && <NavigationItem to="/admin" label="Platform Admin" />}
        <NavigationItem
          to="/dashboard"
          label="Dashboard"
        />

        <NavigationItem
          to="/patients"
          label="Patients"
        />

        <NavigationItem
          to="/appointments"
          label="Appointments"
        />
      </nav>

      <div className="mb-2 mt-8 px-3 text-[10px] font-semibold uppercase tracking-widest text-clinic-ink/35">
        Planned
      </div>

      <nav className="space-y-1">
        <NavigationItem
          to="/treatments"
          label="Treatments"
        />

        <NavigationItem
          to="/billing"
          label="Billing"
        />

        <NavigationItem
          to="/inventory"
          label="Inventory"
        />

        <NavigationItem
          to="/expenses"
          label="Clinic Expenses"
        />

        <NavigationItem
          to="/reports"
          label="Reports"
        />

        {role && (
          <NavigationItem
            to="/helpdesk"
            label="Helpdesk"
          />
        )}
      </nav>
    </aside>
  )
}

function Header({
  clinicName,
  demoMode,
  onSignOut,
}: {
  clinicName: string
  demoMode: boolean
  onSignOut?: () => Promise<void>
}) {
  const [signOutError, setSignOutError] = useState('')

  async function handleSignOut() {
    if (!onSignOut) return
    setSignOutError('')
    try {
      await onSignOut()
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.',
      )
    }
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-clinic-line bg-white px-5 md:px-8">
      <div>
        <div className="text-xs text-clinic-ink/40">
          Clinic
        </div>

        <div className="text-sm font-semibold">
          {clinicName}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {signOutError && (
          <span role="alert" className="text-xs text-red-700">
            {signOutError}
          </span>
        )}
        {onSignOut && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="text-sm font-medium text-clinic-ink/65 hover:text-clinic-ink"
          >
            Sign out
          </button>
        )}
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-clinic-teal text-xs font-semibold text-white">
          {demoMode ? 'DJ' : 'CA'}
        </div>
      </div>
    </header>
  )
}

function MobileNavigation({
  role,
  platformAdmin,
}: {
  role: ClinicRole | null
  platformAdmin: boolean
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="flex gap-2 overflow-x-auto border-b border-clinic-line bg-white px-5 py-3 lg:hidden"
    >
      {platformAdmin && <NavigationItem to="/admin" label="Platform Admin" />}
      <NavigationItem
        to="/dashboard"
        label="Dashboard"
      />

      <NavigationItem
        to="/patients"
        label="Patients"
      />

      <NavigationItem
        to="/appointments"
        label="Appointments"
      />

      <NavigationItem
        to="/treatments"
        label="Treatments"
      />

      <NavigationItem
        to="/billing"
        label="Billing"
      />

      <NavigationItem
        to="/inventory"
        label="Inventory"
      />

      <NavigationItem
        to="/expenses"
        label="Expenses"
      />

      <NavigationItem
        to="/reports"
        label="Reports"
      />

      {role && (
        <NavigationItem
          to="/helpdesk"
          label="Helpdesk"
        />
      )}
    </nav>
  )
}

function NavigationItem({
  to,
  label,
}: {
  to: string
  label: string
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `block shrink-0 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-medium transition ${
          isActive
            ? 'bg-[#0B5148] !text-white'
            : 'text-clinic-ink/60 hover:bg-clinic-paper hover:text-clinic-ink'
        }`
      }
    >
      {label}
    </NavLink>
  )
}

function StatCard({
  title,
  value,
  to,
}: {
  title: string
  value: string
  to: string
}) {
  return (
    <NavLink
      to={to}
      className="group block rounded-2xl border border-clinic-line bg-white p-5 transition hover:-translate-y-0.5 hover:border-clinic-teal/30 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-clinic-teal/30"
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-clinic-ink/40">
        {title}
      </div>

      <div className="mt-3 font-display text-3xl font-semibold">
        {value}
      </div>

      <div className="mt-2 text-xs text-clinic-ink/40 transition group-hover:text-clinic-teal">
        View details →
      </div>
    </NavLink>
  )
}

function DashboardStatusCard({
  title,
  value,
  to,
}: {
  title: string
  value: number
  to: string
}) {
  return (
    <NavLink
      to={to}
      className="group block rounded-2xl border border-clinic-line bg-white p-5 transition hover:-translate-y-0.5 hover:border-clinic-teal/30 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-clinic-teal/30"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-clinic-ink/40">
        {title}
      </p>

      <p className="mt-3 font-display text-3xl font-semibold">
        {value}
      </p>

      <p className="mt-2 text-xs text-clinic-ink/40 transition group-hover:text-clinic-teal">
        View details →
      </p>
    </NavLink>
  )
}

function Panel({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-clinic-line bg-white p-6">
      <h2 className="font-display text-xl font-semibold">
        {title}
      </h2>

      <div className="mt-6">
        {children}
      </div>
    </div>
  )
}

function EmptyState({
  message,
}: {
  message: string
}) {
  return (
    <div className="rounded-xl border border-dashed border-clinic-line bg-clinic-paper p-8 text-center text-sm text-clinic-ink/45">
      {message}
    </div>
  )
}

export default App