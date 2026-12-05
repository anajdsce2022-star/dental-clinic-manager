import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'

export function ClinicNameSetupPage({
  onComplete,
}: {
  onComplete: (name: string) => void
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const clinicName = name.trim()
    setError('')

    if (clinicName.length < 2 || clinicName.length > 120) {
      setError('Enter a clinic name between 2 and 120 characters.')
      return
    }
    if (!supabase) {
      setError('Clinic setup requires a configured Supabase project.')
      return
    }

    setSaving(true)
    try {
      const { error: saveError } = await supabase.rpc('set_my_clinic_name', {
        p_name: clinicName,
      })
      if (saveError) throw saveError
      onComplete(clinicName)
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Could not save the clinic name. Please try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-clinic-paper px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-clinic-line bg-white p-8 shadow-xl">
        <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
          Clinic setup
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-clinic-ink">
          Name your clinic
        </h1>
        <p className="mt-3 text-sm leading-6 text-clinic-ink/60">
          This name identifies your clinic in the app and the platform
          administration dashboard. You can set it once before entering your
          clinic.
        </p>

        <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold text-clinic-ink">
            Clinic name
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              minLength={2}
              required
              autoComplete="organization"
              className="mt-2 w-full rounded-xl border border-clinic-line bg-clinic-paper px-4 py-3 text-sm font-normal outline-none focus:border-clinic-teal focus:ring-4 focus:ring-clinic-teal/10"
              placeholder="e.g. Bright Smile Dental Clinic"
            />
          </label>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-clinic-teal px-5 py-3 text-sm font-semibold text-white hover:bg-clinic-teal/90 disabled:cursor-wait disabled:opacity-60"
          >
            {saving ? 'Saving clinic name…' : 'Save name and enter clinic'}
          </button>
        </form>
      </section>
    </main>
  )
}
