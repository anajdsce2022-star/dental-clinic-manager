import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useClinicAuth } from '../../lib/useClinicAuth'
import {
  clinicRecordSections,
  getClinicRecordSection,
  isClinicRecordCollection,
  type ClinicRecordCollection,
} from '../../lib/clinicRecordSections'
import { supabase } from '../../lib/supabase'

const ticketCategories = [
  { value: 'data_deletion', label: 'Data deletion request' },
  { value: 'account_access', label: 'Account access' },
  { value: 'sync_issue', label: 'Cloud sync' },
  { value: 'bug_report', label: 'Report a problem' },
  { value: 'other', label: 'Other' },
] as const

const ticketPriorities = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
] as const

const ticketStatuses = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'waiting_on_requester', label: 'Waiting on requester' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
] as const

type TicketCategory = (typeof ticketCategories)[number]['value']
type TicketPriority = (typeof ticketPriorities)[number]['value']
type TicketStatus = (typeof ticketStatuses)[number]['value']

type TicketDraft = {
  category: TicketCategory
  priority: TicketPriority
  subject: string
  description: string
  patientRecordKey: string | null
  targetCollection: ClinicRecordCollection | null
  targetRecordKey: string | null
}

type SupportTicket = {
  id: string
  ticket_number: number
  clinic_id: string
  target_clinic_id: string | null
  requester_id: string
  category: TicketCategory
  priority: TicketPriority
  status: TicketStatus
  subject: string
  description: string
  patient_record_key: string | null
  target_collection: ClinicRecordCollection | null
  target_record_key: string | null
  created_at: string
  updated_at: string
}

type TicketMessage = {
  id: string
  ticket_id: string
  author_id: string
  body: string
  created_at: string
}

type TicketActivity = {
  id: number
  ticket_id: string
  actor_id: string | null
  event_type: 'ticket_created' | 'status_changed' | 'priority_changed'
  previous_value: string | null
  new_value: string | null
  occurred_at: string
}

type TimelineEntry =
  | {
      id: string
      createdAt: string
      kind: 'message'
      author: string
      body: string
    }
  | {
      id: string
      createdAt: string
      kind: 'activity'
      body: string
    }

function isOptionValue<T extends string>(
  value: unknown,
  options: readonly { value: T; label: string }[],
): value is T {
  return typeof value === 'string' && options.some((option) => option.value === value)
}

function readTicketDraft(state: unknown): TicketDraft | null {
  if (!state || typeof state !== 'object' || !('ticketDraft' in state)) {
    return null
  }

  const draft = state.ticketDraft
  if (!draft || typeof draft !== 'object') return null

  const value = draft as Record<string, unknown>
  return {
    category: isOptionValue(value.category, ticketCategories)
      ? value.category
      : 'other',
    priority: isOptionValue(value.priority, ticketPriorities)
      ? value.priority
      : 'normal',
    subject:
      typeof value.subject === 'string' ? value.subject.slice(0, 200) : '',
    description:
      typeof value.description === 'string'
        ? value.description.slice(0, 5000)
        : '',
    patientRecordKey:
      typeof value.patientRecordKey === 'string'
        ? value.patientRecordKey.slice(0, 200)
        : null,
    targetCollection: isClinicRecordCollection(value.targetCollection)
      ? value.targetCollection
      : null,
    targetRecordKey:
      typeof value.targetRecordKey === 'string'
        ? value.targetRecordKey.slice(0, 200)
        : null,
  }
}

function optionLabel(
  value: string,
  options: readonly { value: string; label: string }[],
) {
  return options.find((option) => option.value === value)?.label ?? value
}

function ticketNumberLabel(number: number) {
  return `HD-${String(number).padStart(6, '0')}`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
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
  return 'An unexpected helpdesk error occurred.'
}

function getTicketTarget(ticket: SupportTicket) {
  const collection =
    ticket.target_collection ??
    (ticket.patient_record_key ? 'patients' : null)
  const recordKey = ticket.target_record_key ?? ticket.patient_record_key
  return collection ? { collection, recordKey } : null
}

export function HelpdeskPage() {
  const { membership, session } = useClinicAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const role = membership?.role
  const isPlatformAdmin = session?.user.app_metadata.platform_admin === true
  const canManageTickets = role === 'admin' || isPlatformAdmin
  const requesterId = session?.user.id
  const initialDraft = readTicketDraft(location.state)

  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [messages, setMessages] = useState<TicketMessage[]>([])
  const [activities, setActivities] = useState<TicketActivity[]>([])
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all')
  const [isCreating, setIsCreating] = useState(Boolean(initialDraft))
  const [category, setCategory] = useState<TicketCategory>(
    initialDraft?.category ?? 'other',
  )
  const [priority, setPriority] = useState<TicketPriority>(
    initialDraft?.priority ?? 'normal',
  )
  const [subject, setSubject] = useState(initialDraft?.subject ?? '')
  const [description, setDescription] = useState(
    initialDraft?.description ?? '',
  )
  const [patientRecordKey, setPatientRecordKey] = useState(
    initialDraft?.patientRecordKey ?? '',
  )
  const [targetCollection, setTargetCollection] =
    useState<ClinicRecordCollection | null>(initialDraft?.targetCollection ?? null)
  const [targetRecordKey, setTargetRecordKey] =
    useState(initialDraft?.targetRecordKey ?? '')
  const [reply, setReply] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const loadTickets = useCallback(async () => {
    if (!supabase || !membership) {
      setLoading(false)
      setError('Helpdesk requires an authenticated clinic account.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const ticketQuery = supabase
        .from('support_tickets')
        .select(
          'id, ticket_number, clinic_id, target_clinic_id, requester_id, category, priority, status, subject, description, patient_record_key, target_collection, target_record_key, created_at, updated_at',
        )
      const { data: ticketRows, error: ticketError } = isPlatformAdmin
        ? await ticketQuery.order('updated_at', { ascending: false })
        : await ticketQuery
            .eq('clinic_id', membership.clinicId)
            .order('updated_at', { ascending: false })

      if (ticketError) throw ticketError

      const loadedTickets = (ticketRows ?? []) as SupportTicket[]
      const ticketIds = loadedTickets.map((ticket) => ticket.id)
      let loadedMessages: TicketMessage[] = []
      let loadedActivities: TicketActivity[] = []

      if (ticketIds.length > 0) {
        const [
          { data: messageRows, error: messageError },
          { data: activityRows, error: activityError },
        ] = await Promise.all([
          supabase
            .from('support_ticket_messages')
            .select('id, ticket_id, author_id, body, created_at')
            .in('ticket_id', ticketIds)
            .order('created_at'),
          supabase
            .from('support_ticket_activity')
            .select(
              'id, ticket_id, actor_id, event_type, previous_value, new_value, occurred_at',
            )
            .in('ticket_id', ticketIds)
            .order('occurred_at'),
        ])

        if (messageError) throw messageError
        if (activityError) throw activityError
        loadedMessages = (messageRows ?? []) as TicketMessage[]
        loadedActivities = (activityRows ?? []) as TicketActivity[]
      }

      setTickets(loadedTickets)
      setMessages(loadedMessages)
      setActivities(loadedActivities)
      setSelectedTicketId((current) =>
        loadedTickets.some((ticket) => ticket.id === current)
          ? current
          : loadedTickets[0]?.id ?? null,
      )
    } catch (loadError) {
      setError(`Could not load helpdesk tickets: ${getErrorMessage(loadError)}`)
    } finally {
      setLoading(false)
    }
  }, [isPlatformAdmin, membership])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTickets()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadTickets])

  const visibleTickets = useMemo(
    () =>
      statusFilter === 'all'
        ? tickets
        : tickets.filter((ticket) => ticket.status === statusFilter),
    [statusFilter, tickets],
  )

  const selectedTicket =
    tickets.find((ticket) => ticket.id === selectedTicketId) ?? null

  const timeline = useMemo(() => {
    if (!selectedTicket) return []

    const ticketMessages = messages
      .filter((message) => message.ticket_id === selectedTicket.id)
      .map<TimelineEntry>((message) => ({
        id: message.id,
        createdAt: message.created_at,
        kind: 'message',
        author:
          message.author_id === requesterId
            ? 'You'
            : message.author_id === selectedTicket.requester_id
              ? 'Requester'
              : 'Clinic admin',
        body: message.body,
      }))

    const ticketActivities = activities
      .filter((activity) => activity.ticket_id === selectedTicket.id)
      .map<TimelineEntry>((activity) => {
        if (activity.event_type === 'status_changed') {
          return {
            id: `activity-${activity.id}`,
            createdAt: activity.occurred_at,
            kind: 'activity',
            body: `Status changed from ${optionLabel(activity.previous_value ?? '', ticketStatuses)} to ${optionLabel(activity.new_value ?? '', ticketStatuses)}.`,
          }
        }
        if (activity.event_type === 'priority_changed') {
          return {
            id: `activity-${activity.id}`,
            createdAt: activity.occurred_at,
            kind: 'activity',
            body: `Priority changed from ${optionLabel(activity.previous_value ?? '', ticketPriorities)} to ${optionLabel(activity.new_value ?? '', ticketPriorities)}.`,
          }
        }
        return {
          id: `activity-${activity.id}`,
          createdAt: activity.occurred_at,
          kind: 'activity',
          body: 'Ticket created.',
        }
      })

    return [...ticketActivities, ...ticketMessages].sort(
      (left, right) =>
        new Date(left.createdAt).getTime() -
        new Date(right.createdAt).getTime(),
    )
  }, [activities, messages, requesterId, selectedTicket])
  const selectedTarget = selectedTicket ? getTicketTarget(selectedTicket) : null

  function resetForm() {
    setCategory('other')
    setPriority('normal')
    setSubject('')
    setDescription('')
    setPatientRecordKey('')
    setTargetCollection(null)
    setTargetRecordKey('')
    setIsCreating(false)
    navigate('/helpdesk', { replace: true, state: null })
  }

  function startNewTicket() {
    setCategory('other')
    setPriority('normal')
    setSubject('')
    setDescription('')
    setPatientRecordKey('')
    setTargetCollection(null)
    setTargetRecordKey('')
    setIsCreating(true)
    setError('')
  }

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !membership) return

    setSaving(true)
    setError('')
    try {
      const { data, error: createError } = await supabase
        .from('support_tickets')
        .insert({
          clinic_id: membership.clinicId,
          target_clinic_id: membership.clinicId,
          category,
          priority,
          subject: subject.trim(),
          description: description.trim(),
          patient_record_key: patientRecordKey.trim() || null,
          target_collection: targetCollection,
          target_record_key: targetRecordKey.trim() || null,
        })
        .select('id')
        .single()

      if (createError) throw createError
      resetForm()
      await loadTickets()
      setSelectedTicketId(data.id)
    } catch (createError) {
      setError(`Could not submit ticket: ${getErrorMessage(createError)}`)
    } finally {
      setSaving(false)
    }
  }

  async function addReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !selectedTicket || !reply.trim()) return

    setSaving(true)
    setError('')
    try {
      const { error: replyError } = await supabase
        .from('support_ticket_messages')
        .insert({ ticket_id: selectedTicket.id, body: reply.trim() })

      if (replyError) throw replyError
      setReply('')
      await loadTickets()
    } catch (replyError) {
      setError(`Could not send reply: ${getErrorMessage(replyError)}`)
    } finally {
      setSaving(false)
    }
  }

  async function updateTicket(
    ticket: SupportTicket,
    changes: { status?: TicketStatus; priority?: TicketPriority },
  ) {
    if (!supabase || !canManageTickets || !membership) return

    setSaving(true)
    setError('')
    try {
      const updateQuery = supabase
        .from('support_tickets')
        .update(changes)
        .eq('id', ticket.id)
      const { data, error: updateError } = isPlatformAdmin
        ? await updateQuery.select('id').maybeSingle()
        : await updateQuery
            .eq('clinic_id', membership.clinicId)
            .select('id')
            .maybeSingle()

      if (updateError) throw updateError
      if (!data) throw new Error('No ticket was updated. Check admin access and retry.')
      await loadTickets()
    } catch (updateError) {
      setError(`Could not update ticket: ${getErrorMessage(updateError)}`)
    } finally {
      setSaving(false)
    }
  }

  function openRequestedRecord(ticket: SupportTicket) {
    const target = getTicketTarget(ticket)
    if (!target) return
    const section = getClinicRecordSection(target.collection)
    if (!section) return

    const queryKey: Record<ClinicRecordCollection, string> = {
      patients: 'patientId',
      appointments: 'appointmentId',
      treatments: 'treatmentId',
      treatment_catalogue: 'recordId',
      invoices: 'invoiceId',
      inventory: 'itemId',
      inventory_history: 'recordId',
      inventory_rules: 'recordId',
      inventory_catalogue: 'recordId',
      expenses: 'expenseId',
    }
    const params = new URLSearchParams()
    if (target.recordKey) {
      params.set(queryKey[target.collection], target.recordKey)
    }
    if (isPlatformAdmin) {
      params.set('clinicId', ticket.target_clinic_id ?? ticket.clinic_id)
    }
    navigate(`${section.path}?${params.toString()}`)
  }

  if (!role && !isPlatformAdmin) {
    return (
      <section className="rounded-2xl border border-clinic-line bg-white p-8">
        <h1 className="font-display text-3xl font-semibold">Helpdesk</h1>
        <p className="mt-3 text-sm text-clinic-ink/60">
          Helpdesk tickets are available to signed-in clinic accounts.
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
            Clinic support
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold">Helpdesk</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-clinic-ink/60">
            Raise a request and follow its status and replies. Avoid passwords,
            payment details, and unnecessary patient or clinical information.
          </p>
        </div>
        {!isCreating && (
          <button
            type="button"
            onClick={startNewTicket}
            className="rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white hover:bg-clinic-teal/90"
          >
            New ticket
          </button>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {isCreating ? (
        <form
          onSubmit={createTicket}
          className="max-w-3xl space-y-5 rounded-2xl border border-clinic-line bg-white p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                Submit a support request
              </h2>
              <p className="mt-1 text-sm text-clinic-ink/55">
                An admin can review and reply. Submitting a request does not
                delete or change clinic records.
              </p>
            </div>
            <button
              type="button"
              onClick={resetForm}
              className="text-sm font-medium text-clinic-ink/60 hover:text-clinic-ink"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Category
              <select
                aria-label="Category"
                value={category}
                onChange={(event) => {
                  if (isOptionValue(event.target.value, ticketCategories)) {
                    setCategory(event.target.value)
                  }
                }}
                className="input-field mt-1.5"
              >
                {ticketCategories.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium">
              Priority
              <select
                aria-label="Priority"
                value={priority}
                onChange={(event) => {
                  if (isOptionValue(event.target.value, ticketPriorities)) {
                    setPriority(event.target.value)
                  }
                }}
                className="input-field mt-1.5"
              >
                {ticketPriorities.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-sm font-medium">
            Affected section
            <select
              aria-label="Affected section"
              value={targetCollection ?? ''}
              onChange={(event) => {
                if (!event.target.value) {
                  setTargetCollection(null)
                } else if (isClinicRecordCollection(event.target.value)) {
                  setTargetCollection(event.target.value)
                }
              }}
              className="input-field mt-1.5"
            >
              <option value="">Not specific to a record section</option>
              {clinicRecordSections.map((section) => (
                <option key={section.collection} value={section.collection}>
                  {section.label}
                </option>
              ))}
            </select>
          </label>

          {targetCollection && (
            <label className="block text-sm font-medium">
              Record ID (optional)
              <input
                aria-label="Record ID"
                maxLength={200}
                value={targetRecordKey}
                onChange={(event) => setTargetRecordKey(event.target.value)}
                className="input-field mt-1.5"
              />
              <span className="mt-1 block text-xs font-normal text-clinic-ink/50">
                Add the record ID to let the admin open the exact item.
              </span>
            </label>
          )}

          <label className="block text-sm font-medium">
            Subject
            <input
              aria-label="Subject"
              required
              minLength={5}
              maxLength={200}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              className="input-field mt-1.5"
            />
          </label>

          <label className="block text-sm font-medium">
            Details
            <textarea
              aria-label="Details"
              required
              maxLength={5000}
              rows={5}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="input-field mt-1.5 resize-y"
            />
          </label>

          {patientRecordKey && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Patient record reference: <strong>{patientRecordKey}</strong>.
              The admin will review the request; this form does not delete the
              patient or linked records.
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-clinic-line px-5 py-3 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Submitting…' : 'Submit ticket'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside className="overflow-hidden rounded-2xl border border-clinic-line bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-clinic-line p-4">
              <h2 className="font-semibold">
                {isPlatformAdmin
                  ? 'All clinic tickets'
                  : role === 'admin'
                    ? 'Clinic tickets'
                    : 'My tickets'}
              </h2>
              {canManageTickets && (
                <select
                  aria-label="Filter tickets by status"
                  value={statusFilter}
                  onChange={(event) => {
                    const value = event.target.value
                    setStatusFilter(
                      isOptionValue(value, ticketStatuses) ? value : 'all',
                    )
                  }}
                  className="rounded-lg border border-clinic-line px-2 py-1.5 text-xs"
                >
                  <option value="all">All statuses</option>
                  {ticketStatuses.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loading ? (
              <p role="status" className="p-5 text-sm text-clinic-ink/55">
                Loading tickets…
              </p>
            ) : visibleTickets.length === 0 ? (
              <p className="p-5 text-sm leading-6 text-clinic-ink/55">
                No tickets to display. Use “New ticket” to contact the clinic
                admin.
              </p>
            ) : (
              <ul className="max-h-[70vh] divide-y divide-clinic-line overflow-y-auto">
                {visibleTickets.map((ticket) => (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketId(ticket.id)}
                      aria-current={selectedTicketId === ticket.id ? 'true' : undefined}
                      className={`w-full p-4 text-left transition hover:bg-clinic-paper/70 ${
                        selectedTicketId === ticket.id ? 'bg-clinic-paper' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-clinic-teal">
                          {ticketNumberLabel(ticket.ticket_number)}
                        </span>
                        <span className="rounded-full bg-clinic-paper px-2.5 py-1 text-xs">
                          {optionLabel(ticket.status, ticketStatuses)}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm font-semibold">
                        {ticket.subject}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-clinic-ink/50">
                        <span>{optionLabel(ticket.category, ticketCategories)}</span>
                        <span>{formatDate(ticket.updated_at)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <div className="min-w-0">
            {selectedTicket ? (
              <article className="rounded-2xl border border-clinic-line bg-white">
                <header className="space-y-4 border-b border-clinic-line p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-clinic-teal">
                        {ticketNumberLabel(selectedTicket.ticket_number)}
                      </p>
                      <h2 className="mt-2 font-display text-2xl font-semibold">
                        {selectedTicket.subject}
                      </h2>
                      <p className="mt-2 text-sm text-clinic-ink/55">
                        {optionLabel(selectedTicket.category, ticketCategories)}
                        {' · '}
                        Submitted {formatDate(selectedTicket.created_at)}
                      </p>
                    </div>
                    <span className="rounded-full bg-clinic-paper px-3 py-1.5 text-xs font-semibold">
                      {optionLabel(selectedTicket.status, ticketStatuses)}
                    </span>
                  </div>

                  {selectedTicket.patient_record_key && (
                    <p className="text-xs text-clinic-ink/55">
                      Patient record reference:{' '}
                      <span className="font-mono">
                        {selectedTicket.patient_record_key}
                      </span>
                    </p>
                  )}

                  {selectedTarget && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-clinic-line bg-clinic-paper/60 p-4">
                      <div className="text-sm">
                        <p className="font-semibold">
                          Affected section:{' '}
                          {getClinicRecordSection(selectedTarget.collection)?.label ??
                            selectedTarget.collection}
                        </p>
                        {selectedTarget.recordKey && (
                          <p className="mt-1 text-xs text-clinic-ink/55">
                            Record ID: <span className="font-mono">{selectedTarget.recordKey}</span>
                          </p>
                        )}
                        {isPlatformAdmin && (
                          <p className="mt-1 text-xs text-clinic-ink/55">
                            Clinic ID:{' '}
                            <span className="font-mono">
                              {selectedTicket.target_clinic_id ?? selectedTicket.clinic_id}
                            </span>
                          </p>
                        )}
                      </div>
                      {canManageTickets && (
                        <button
                          type="button"
                          onClick={() => openRequestedRecord(selectedTicket)}
                          className="rounded-lg bg-clinic-teal px-4 py-2 text-sm font-semibold text-white"
                        >
                          {selectedTarget.recordKey ? 'Open requested record' : 'Open section'}
                        </button>
                      )}
                    </div>
                  )}

                  {canManageTickets && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-semibold text-clinic-ink/60">
                        Ticket status
                        <select
                          aria-label="Ticket status"
                          value={selectedTicket.status}
                          disabled={saving}
                          onChange={(event) => {
                            if (isOptionValue(event.target.value, ticketStatuses)) {
                              void updateTicket(selectedTicket, {
                                status: event.target.value,
                              })
                            }
                          }}
                          className="mt-1.5 w-full rounded-lg border border-clinic-line px-3 py-2 text-sm font-normal text-clinic-ink"
                        >
                          {ticketStatuses.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-clinic-ink/60">
                        Priority
                        <select
                          aria-label="Ticket priority"
                          value={selectedTicket.priority}
                          disabled={saving}
                          onChange={(event) => {
                            if (isOptionValue(event.target.value, ticketPriorities)) {
                              void updateTicket(selectedTicket, {
                                priority: event.target.value,
                              })
                            }
                          }}
                          className="mt-1.5 w-full rounded-lg border border-clinic-line px-3 py-2 text-sm font-normal text-clinic-ink"
                        >
                          {ticketPriorities.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </header>

                <div className="space-y-5 p-5 sm:p-6">
                  <section className="rounded-xl bg-clinic-paper/70 p-4">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-clinic-ink/45">
                      Request details
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-6">
                      {selectedTicket.description}
                    </p>
                  </section>

                  <section aria-label="Ticket conversation and history">
                    <h3 className="mb-3 text-sm font-semibold">
                      Conversation &amp; history
                    </h3>
                    <ol className="space-y-3">
                      {timeline.map((entry) => (
                        <li
                          key={entry.id}
                          className={
                            entry.kind === 'activity'
                              ? 'rounded-lg bg-clinic-paper/60 px-3 py-2 text-xs text-clinic-ink/60'
                              : 'rounded-xl border border-clinic-line p-4'
                          }
                        >
                          {entry.kind === 'activity' ? (
                            <p>
                              {entry.body} · {formatDate(entry.createdAt)}
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold">{entry.author}</span>
                                <time className="text-clinic-ink/45">
                                  {formatDate(entry.createdAt)}
                                </time>
                              </div>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
                                {entry.body}
                              </p>
                            </>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>

                  {selectedTicket.status !== 'closed' ? (
                    <form onSubmit={addReply} className="space-y-3">
                      <label className="block text-sm font-medium">
                        Reply
                        <textarea
                          aria-label="Reply"
                          required
                          maxLength={5000}
                          rows={3}
                          value={reply}
                          onChange={(event) => setReply(event.target.value)}
                          className="input-field mt-1.5 resize-y"
                        />
                      </label>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving || !reply.trim()}
                          className="rounded-xl bg-clinic-teal px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {saving ? 'Sending…' : 'Send reply'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="rounded-xl border border-clinic-line bg-clinic-paper/60 p-4 text-sm text-clinic-ink/60">
                      This ticket is closed. Contact the admin to reopen it.
                    </p>
                  )}
                </div>
              </article>
            ) : (
              <div className="flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-clinic-line bg-white p-8 text-center">
                <div>
                  <h2 className="font-display text-2xl font-semibold">
                    {isPlatformAdmin
                      ? 'Platform support queue'
                      : role === 'admin'
                        ? 'Support queue'
                        : 'Your support requests'}
                  </h2>
                  <p className="mt-2 text-sm text-clinic-ink/55">
                    Select a ticket or create a new request to get help.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
