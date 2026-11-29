import { useState, type FormEvent } from 'react'
import { useClinicAuth } from '../../lib/useClinicAuth'

function goToSignIn() {
  const signInUrl = new URL(import.meta.env.BASE_URL, window.location.origin)
  signInUrl.hash = '/login'
  window.location.replace(signInUrl.toString())
}

export function PasswordResetPage() {
  const { loading, session, updatePassword, signOut } = useClinicAuth()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [updated, setUpdated] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await updatePassword(password)
      setUpdated(true)
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : 'Could not update the password. Request a new reset link.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReturnToSignIn() {
    setError('')
    try {
      await signOut()
      goToSignIn()
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : 'Password updated, but sign-out failed. Please reload the page.',
      )
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-clinic-paper px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-clinic-line bg-white p-7 shadow-xl sm:p-9">
        <div className="mb-8 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-clinic-teal">
            Joshi Dental Clinic
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-clinic-ink">
            Set a new password
          </h1>
        </div>

        {loading ? (
          <p role="status" className="text-center text-sm text-clinic-ink/60">
            Checking your reset link…
          </p>
        ) : !session ? (
          <div className="space-y-5 text-center">
            <p className="text-sm leading-6 text-clinic-ink/65">
              This reset link is invalid or expired. Request a new one from the
              sign-in page.
            </p>
            <button
              type="button"
              onClick={goToSignIn}
              className="w-full rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white"
            >
              Return to sign in
            </button>
          </div>
        ) : updated ? (
          <div className="space-y-5 text-center">
            <p role="status" className="text-sm leading-6 text-green-800">
              Your password has been updated.
            </p>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={handleReturnToSignIn}
              className="w-full rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white"
            >
              Return to sign in
            </button>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit}>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <div>
              <label
                htmlFor="new-password"
                className="mb-1.5 block text-sm font-medium text-clinic-ink"
              >
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>
            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1.5 block text-sm font-medium text-clinic-ink"
              >
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Updating…' : 'Update password'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
