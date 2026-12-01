import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { requestClinicRecordDeletion } from '../../lib/clinicDeletionRequests'
import type { ClinicRole } from '../../lib/clinicAuthTypes'
import { persistClinicData } from '../../lib/clinicDataStorage'

type Expense = {
  id: string
  date: string
  category: string
  labName: string
  description: string
  serviceOrProduct: string
  amount: number
  notes: string
  createdAt: string
}

const STORAGE_KEY = 'joshi-dental-clinic-expenses'

const categories = [
  'Lab & Material Cost',
  'Equipment',
  'Utilities',
  'Staff',
  'Rent',
  'Maintenance',
  'Other',
]

function isExpenseCategory(value: unknown): value is string {
  return typeof value === 'string' && categories.includes(value)
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

function isExpense(value: unknown): value is Expense {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const record = value as Record<string, unknown>

  return (
    typeof record.id === 'string' &&
    record.id.trim().length > 0 &&
    isValidDate(record.date) &&
    isExpenseCategory(record.category) &&
    typeof record.labName === 'string' &&
    typeof record.description === 'string' &&
    record.description.trim().length > 0 &&
    typeof record.serviceOrProduct === 'string' &&
    typeof record.amount === 'number' &&
    Number.isFinite(record.amount) &&
    record.amount > 0 &&
    typeof record.notes === 'string' &&
    typeof record.createdAt === 'string'
  )
}

function loadExpenses(): Expense[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)

    if (!saved) return []

    const parsed: unknown = JSON.parse(saved)

    if (!Array.isArray(parsed)) return []

    const seenIds = new Set<string>()

    return parsed.filter((expense): expense is Expense => {
      if (!isExpense(expense) || seenIds.has(expense.id)) return false
      seenIds.add(expense.id)
      return true
    })
  } catch {
    return []
  }
}

function saveExpenses(expenses: Expense[]) {
  persistClinicData(STORAGE_KEY, JSON.stringify(expenses))
}

function todayISO() {
  const today = new Date()

  return `${today.getFullYear()}-${String(
    today.getMonth() + 1,
  ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function formatCurrency(amount: number) {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

function formatDate(date: string) {
  if (!date) return '—'

  const parts = date.split('-')

  if (parts.length !== 3) return date

  return `${parts[2]}-${parts[1]}-${parts[0]}`
}

export function ExpensesPage({
  role,
  demoMode = false,
}: {
  role: ClinicRole | null
  demoMode?: boolean
}) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const canDeleteRecords = demoMode || role === 'admin'
  const [expenses, setExpenses] = useState<Expense[]>(loadExpenses)
  const [showForm, setShowForm] = useState(false)
  const [search, setSearch] = useState(() => searchParams.get('expenseId') ?? '')
  const [categoryFilter, setCategoryFilter] = useState('All')

  const [date, setDate] = useState(todayISO())
  const [category, setCategory] = useState('Lab & Material Cost')
  const [labName, setLabName] = useState('')
  const [description, setDescription] = useState('')
  const [serviceOrProduct, setServiceOrProduct] = useState('')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')

  const [error, setError] = useState('')

  const filteredExpenses = useMemo(() => {
    const query = search.trim().toLowerCase()

    return [...expenses]
      .filter((expense) => {
        if (
          categoryFilter !== 'All' &&
          expense.category !== categoryFilter
        ) {
          return false
        }

        if (!query) return true

        return [
          expense.labName,
          expense.description,
          expense.serviceOrProduct,
          expense.notes,
          expense.category,
          expense.id,
        ].some((value) =>
          value.toLowerCase().includes(query),
        )
      })
      .sort((a, b) =>
        b.date.localeCompare(a.date),
      )
  }, [expenses, search, categoryFilter])

  const totalExpenses = useMemo(
    () =>
      expenses.reduce(
        (total, expense) =>
          total + Number(expense.amount || 0),
        0,
      ),
    [expenses],
  )

  const labExpenses = useMemo(
    () =>
      expenses
        .filter(
          (expense) =>
            expense.category ===
            'Lab & Material Cost',
        )
        .reduce(
          (total, expense) =>
            total + Number(expense.amount || 0),
          0,
        ),
    [expenses],
  )

  function resetForm() {
    setDate(todayISO())
    setCategory('Lab & Material Cost')
    setLabName('')
    setDescription('')
    setServiceOrProduct('')
    setAmount('')
    setNotes('')
    setError('')
  }

  function openForm() {
    resetForm()
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    resetForm()
  }

  function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    setError('')

    const numericAmount = Number(amount)

    if (!date) {
      setError('Please select an expense date.')
      return
    }

    if (!description.trim()) {
      setError('Expense description is required.')
      return
    }

    if (!amount || Number.isNaN(numericAmount)) {
      setError('Please enter a valid amount.')
      return
    }

    if (numericAmount <= 0) {
      setError('Amount must be greater than zero.')
      return
    }

    if (
      category === 'Lab & Material Cost' &&
      !labName.trim()
    ) {
      setError(
        'Please enter the laboratory name for a lab expense.',
      )
      return
    }

    const newExpense: Expense = {
      id: `expense-${Date.now()}`,
      date,
      category,
      labName: labName.trim(),
      description: description.trim(),
      serviceOrProduct: serviceOrProduct.trim(),
      amount: numericAmount,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    }

    const updatedExpenses = [
      ...expenses,
      newExpense,
    ]

    saveExpenses(updatedExpenses)
    setExpenses(updatedExpenses)

    closeForm()
  }

  function deleteExpense(id: string) {
    const expense = expenses.find((record) => record.id === id)
    if (!expense) return
    if (!canDeleteRecords) {
      requestClinicRecordDeletion(navigate, {
        recordType: 'Expense record',
        recordId: expense.id,
        collection: 'expenses',
      })
      return
    }

    const confirmed = window.confirm(
      'Delete this expense record?',
    )

    if (!confirmed) return

    const updatedExpenses = expenses.filter(
      (expense) => expense.id !== id,
    )

    saveExpenses(updatedExpenses)
    setExpenses(updatedExpenses)
  }

  return (
    <section>
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-medium text-clinic-teal">
            FINANCIAL RECORDS
          </p>

          <h1 className="mt-2 font-display text-4xl font-semibold text-clinic-ink">
            Clinic expenses
          </h1>

          <p className="mt-2 max-w-2xl text-clinic-ink/55">
            Record clinic expenses, including laboratory
            and material costs, services received, and
            products purchased.
          </p>
        </div>

        <button
          type="button"
          onClick={openForm}
          className="rounded-xl bg-[#0B5148] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#083f38] focus:outline-none focus:ring-2 focus:ring-clinic-teal/30"
        >
          + Add expense
        </button>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <SummaryCard
          title="Total expenses"
          value={formatCurrency(totalExpenses)}
          description={`${expenses.length} recorded expense${
            expenses.length === 1 ? '' : 's'
          }`}
        />

        <SummaryCard
          title="Lab & material"
          value={formatCurrency(labExpenses)}
          description="Laboratory and material-related costs"
        />
      </div>

      <div className="mt-8 rounded-2xl border border-clinic-line bg-white p-5">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="flex-1">
            <label
              htmlFor="expense-search"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-clinic-ink/40"
            >
              Search expenses
            </label>

            <input
              id="expense-search"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search lab, product, service..."
              className="w-full rounded-xl border border-clinic-line bg-clinic-paper px-4 py-3 text-sm outline-none transition focus:border-clinic-teal focus:ring-2 focus:ring-clinic-teal/10"
            />
          </div>

          <div className="md:w-64">
            <label
              htmlFor="expense-category-filter"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-clinic-ink/40"
            >
              Category
            </label>

            <select
              id="expense-category-filter"
              value={categoryFilter}
              onChange={(event) =>
                setCategoryFilter(event.target.value)
              }
              className="w-full rounded-xl border border-clinic-line bg-clinic-paper px-4 py-3 text-sm outline-none transition focus:border-clinic-teal focus:ring-2 focus:ring-clinic-teal/10"
            >
              <option value="All">All categories</option>

              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-clinic-line bg-white">
        <div className="border-b border-clinic-line px-6 py-5">
          <h2 className="font-display text-xl font-semibold">
            Expense records
          </h2>

          <p className="mt-1 text-sm text-clinic-ink/45">
            {filteredExpenses.length} record
            {filteredExpenses.length === 1 ? '' : 's'} shown
          </p>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-medium text-clinic-ink/70">
              No expenses found.
            </p>

            <p className="mt-2 text-sm text-clinic-ink/45">
              Add your first clinic expense to start
              tracking costs.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-clinic-line">
            {filteredExpenses.map((expense) => (
              <div
                key={expense.id}
                className="p-5 transition hover:bg-clinic-paper/60 md:p-6"
              >
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-clinic-teal/10 px-3 py-1 text-xs font-semibold text-clinic-teal">
                        {expense.category}
                      </span>

                      <span className="text-xs text-clinic-ink/40">
                        {formatDate(expense.date)}
                      </span>
                    </div>

                    <h3 className="mt-3 font-semibold">
                      {expense.description}
                    </h3>

                    {expense.labName && (
                      <p className="mt-1 text-sm text-clinic-ink/55">
                        <span className="font-medium">
                          Lab:
                        </span>{' '}
                        {expense.labName}
                      </p>
                    )}

                    {expense.serviceOrProduct && (
                      <p className="mt-1 text-sm text-clinic-ink/55">
                        <span className="font-medium">
                          Service / Product:
                        </span>{' '}
                        {expense.serviceOrProduct}
                      </p>
                    )}

                    {expense.notes && (
                      <p className="mt-2 text-sm text-clinic-ink/45">
                        {expense.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-5 lg:min-w-48 lg:justify-end">
                    <div className="text-left lg:text-right">
                      <p className="text-xs font-semibold uppercase tracking-wide text-clinic-ink/35">
                        Amount
                      </p>

                      <p className="mt-1 font-display text-2xl font-semibold">
                        {formatCurrency(expense.amount)}
                      </p>
                    </div>

                    {canDeleteRecords ? (
                      <button
                        type="button"
                        onClick={() => deleteExpense(expense.id)}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50"
                      >
                        Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => deleteExpense(expense.id)}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-clinic-teal transition hover:bg-clinic-paper"
                      >
                        Request via Helpdesk
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-clinic-line bg-white px-6 py-5">
              <div>
                <h2 className="font-display text-2xl font-semibold">
                  Add clinic expense
                </h2>

                <p className="mt-1 text-sm text-clinic-ink/45">
                  Record a cost incurred by the clinic.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                aria-label="Close expense form"
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-clinic-ink/45 transition hover:bg-clinic-paper hover:text-clinic-ink"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-5 p-6"
            >
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                >
                  {error}
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Expense date" required>
                  <input
                    type="date"
                    value={date}
                    onChange={(event) =>
                      setDate(event.target.value)
                    }
                    className={inputClass}
                  />
                </Field>

                <Field label="Category" required>
                  <select
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value)
                    }
                    className={inputClass}
                  >
                    {categories.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {category === 'Lab & Material Cost' && (
                <Field label="Laboratory name" required>
                  <input
                    value={labName}
                    onChange={(event) =>
                      setLabName(event.target.value)
                    }
                    placeholder="e.g. ABC Dental Lab"
                    className={inputClass}
                  />
                </Field>
              )}

              <Field label="Expense description" required>
                <input
                  value={description}
                  onChange={(event) =>
                    setDescription(event.target.value)
                  }
                  placeholder="e.g. Zirconia crown fabrication"
                  className={inputClass}
                />
              </Field>

              <Field label="Service / Product received">
                <input
                  value={serviceOrProduct}
                  onChange={(event) =>
                    setServiceOrProduct(event.target.value)
                  }
                  placeholder="e.g. Crown, denture, impression material..."
                  className={inputClass}
                />
              </Field>

              <Field label="Amount (₹)" required>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(event) =>
                    setAmount(event.target.value)
                  }
                  placeholder="0"
                  className={inputClass}
                />
              </Field>

              <Field label="Notes">
                <textarea
                  value={notes}
                  onChange={(event) =>
                    setNotes(event.target.value)
                  }
                  placeholder="Optional additional details..."
                  rows={3}
                  className={inputClass}
                />
              </Field>

              <div className="flex flex-col-reverse gap-3 border-t border-clinic-line pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold text-clinic-ink/65 transition hover:bg-clinic-paper"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="rounded-xl bg-[#0B5148] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#083f38] focus:outline-none focus:ring-2 focus:ring-clinic-teal/30"
                >
                  Save expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}

const inputClass =
  'w-full rounded-xl border border-clinic-line bg-clinic-paper px-4 py-3 text-sm outline-none transition focus:border-clinic-teal focus:ring-2 focus:ring-clinic-teal/10'

function Field({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-clinic-ink/45">
        {label}
        {required && (
          <span className="ml-1 text-red-500">*</span>
        )}
      </span>

      {children}
    </label>
  )
}

function SummaryCard({
  title,
  value,
  description,
}: {
  title: string
  value: string
  description: string
}) {
  return (
    <div className="rounded-2xl border border-clinic-line bg-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-clinic-ink/40">
        {title}
      </p>

      <p className="mt-3 font-display text-3xl font-semibold">
        {value}
      </p>

      <p className="mt-2 text-sm text-clinic-ink/45">
        {description}
      </p>
    </div>
  )
}