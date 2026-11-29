import { useState, type FormEvent } from 'react'
import { useClinicAuth } from '../../lib/useClinicAuth'

export function LoginPage() {
  const {
    configured,
    demoMode,
    signIn,
    requestPasswordReset,
    error: authError,
  } = useClinicAuth()
  const showDemoMode = import.meta.env.DEV && demoMode
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resetMode, setResetMode] = useState(false)
  const [resetEmailSent, setResetEmailSent] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      await signIn(email.trim(), password)
    } catch (signInError) {
      setError(
        signInError instanceof Error
          ? signInError.message
          : 'Sign-in failed. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handlePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setResetEmailSent(false)
    setSubmitting(true)

    try {
      await requestPasswordReset(email.trim())
      setResetEmailSent(true)
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : 'Could not send the reset email. Please try again.',
      )
    } finally {
      setSubmitting(false)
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
            Sign in to your clinic
          </h1>
          <p className="mt-2 text-sm text-clinic-ink/60">
            {showDemoMode
              ? 'Sign in to this local demo.'
              : 'Use the account provided by your clinic administrator.'}
          </p>
        </div>

        {showDemoMode && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
          >
            Local demo credentials: ID <strong>djoe</strong>, password{' '}
            <strong>djoe123</strong>. This login is only available in local
            development and is not suitable for real patient information.
          </div>
        )}

        {!configured && !showDemoMode && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
          >
            Cloud sign-in is not configured yet. Add the Supabase project URL
            and publishable key to <code>.env.local</code>. Do not use a
            service-role key in the app.
          </div>
        )}

        {(error || authError) && (
          <p
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {error || authError}
          </p>
        )}

        {resetMode ? (
          <form className="space-y-5" onSubmit={handlePasswordReset}>
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-sm font-medium text-clinic-ink"
              >
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
                className="input-field"
              />
            </div>

            {resetEmailSent && (
              <p
                role="status"
                className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800"
              >
                If an account exists for this email, password reset
                instructions have been sent.
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Sending…' : 'Send reset link'}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetMode(false)
                setResetEmailSent(false)
                setError('')
              }}
              className="w-full rounded-xl border border-clinic-line px-4 py-3 text-sm font-semibold hover:bg-clinic-paper"
            >
              Back to sign in
            </button>
          </form>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-clinic-ink"
              >
                {showDemoMode ? 'Demo ID' : 'Email'}
              </label>
              <input
                id="login-email"
                type={showDemoMode ? 'text' : 'email'}
                autoComplete={showDemoMode ? 'username' : 'email'}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={(!configured && !showDemoMode) || submitting}
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-clinic-ink"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={(!configured && !showDemoMode) || submitting}
                className="input-field"
              />
            </div>

            {configured && (
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setResetEmailSent(false)
                  setResetMode(true)
                }}
                className="text-sm font-medium text-clinic-teal hover:underline"
              >
                Forgot password?
              </button>
            )}

            <button
              type="submit"
              disabled={(!configured && !showDemoMode) || submitting}
              className="w-full rounded-xl bg-clinic-teal px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs leading-5 text-clinic-ink/45">
          {showDemoMode
            ? 'Local demo only. Do not enter real patient information.'
            : 'Accounts are created by the clinic administrator. Public sign-up is disabled.'}
        </p>
      </section>
    </main>
  )
}
