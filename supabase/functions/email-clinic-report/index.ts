import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type ClinicRecord = {
  collection: string
  data: Record<string, unknown>
}

function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function inRange(value: unknown, fromDate: string, toDate: string) {
  return typeof value === 'string' && value.slice(0, 10) >= fromDate &&
    value.slice(0, 10) <= toDate
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: corsHeaders })
  }

  const authorization = request.headers.get('Authorization')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')
  const resendApiKey = Deno.env.get('RESEND_API_KEY')
  const reportFromEmail = Deno.env.get('REPORT_FROM_EMAIL')

  if (!authorization || !supabaseUrl || !supabaseKey) {
    return Response.json({ error: 'Authenticated Supabase access is required.' }, {
      status: 401,
      headers: corsHeaders,
    })
  }
  if (!resendApiKey || !reportFromEmail) {
    return Response.json({ error: 'Report email delivery is not configured.' }, {
      status: 503,
      headers: corsHeaders,
    })
  }

  let dateRange: unknown
  try {
    dateRange = await request.json()
  } catch {
    return Response.json({ error: 'Provide a valid report date range.' }, {
      status: 400,
      headers: corsHeaders,
    })
  }

  if (!dateRange || typeof dateRange !== 'object') {
    return Response.json({ error: 'Provide a valid report date range.' }, {
      status: 400,
      headers: corsHeaders,
    })
  }
  const { fromDate, toDate } = dateRange as Record<string, unknown>
  if (!isISODate(fromDate) || !isISODate(toDate) || fromDate > toDate) {
    return Response.json({ error: 'Provide a valid report date range.' }, {
      status: 400,
      headers: corsHeaders,
    })
  }

  const client = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  const { data: userResult, error: userError } = await client.auth.getUser()
  if (
    userError ||
    !userResult.user?.email ||
    !userResult.user.email_confirmed_at
  ) {
    return Response.json({ error: 'Could not verify the signed-in account email.' }, {
      status: 401,
      headers: corsHeaders,
    })
  }

  const { data: membership, error: membershipError } = await client
    .from('clinic_members')
    .select('clinic_id')
    .eq('user_id', userResult.user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (membershipError || !membership) {
    return Response.json({ error: 'An active private clinic membership is required.' }, {
      status: 403,
      headers: corsHeaders,
    })
  }

  const records: ClinicRecord[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client
      .from('clinic_records')
      .select('collection, data')
      .eq('clinic_id', membership.clinic_id)
      .range(offset, offset + 999)
    if (error) {
      return Response.json({ error: 'Could not load clinic analytics.' }, {
        status: 500,
        headers: corsHeaders,
      })
    }
    records.push(...(data as ClinicRecord[]))
    if (data.length < 1000) break
  }

  const patients = records.filter((record) =>
    record.collection === 'patients' && inRange(record.data.createdAt, fromDate, toDate)
  ).length
  const appointments = records.filter((record) =>
    record.collection === 'appointments' && inRange(record.data.date, fromDate, toDate)
  )
  const invoices = records.filter((record) =>
    record.collection === 'invoices' && inRange(record.data.date, fromDate, toDate)
  )
  const amountBilled = invoices.reduce(
    (total, record) => total + Number(record.data.total || 0),
    0,
  )
  const amountReceived = invoices.reduce(
    (total, record) => total + Number(record.data.amountPaid || 0),
    0,
  )

  const summary = [
    `Clinic report: ${fromDate} to ${toDate}`,
    '',
    `New patients: ${patients}`,
    `Appointments: ${appointments.length}`,
    `Appointments completed: ${appointments.filter((record) => record.data.status === 'Completed').length}`,
    `Invoices: ${invoices.length}`,
    `Total billed: INR ${Math.round(amountBilled).toLocaleString('en-IN')}`,
    `Payments received: INR ${Math.round(amountReceived).toLocaleString('en-IN')}`,
    `Outstanding: INR ${Math.max(0, amountBilled - amountReceived).toLocaleString('en-IN')}`,
    '',
    'This summary contains clinic-level totals only. It does not include patient names or clinical records.',
  ].join('\n')

  const emailResponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: reportFromEmail,
      to: [userResult.user.email],
      subject: `Your clinic report (${fromDate} – ${toDate})`,
      text: summary,
    }),
  })

  if (!emailResponse.ok) {
    return Response.json({ error: 'The report email could not be delivered.' }, {
      status: 502,
      headers: corsHeaders,
    })
  }

  return Response.json({ sent: true }, { headers: corsHeaders })
})
