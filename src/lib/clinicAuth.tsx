import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from './supabase'
import { ClinicAuthContext } from './clinicAuthContext'
import type {
  ClinicAuthContextValue,
  ClinicMembership,
} from './clinicAuthTypes'

const demoSessionKey = 'joshi-dental-clinic-demo-session'
const demoLoginId = 'djoe'
const demoPassword = 'djoe123'

export function ClinicAuthProvider({ children }: { children: ReactNode }) {
  const demoMode = import.meta.env.DEV && !supabaseConfigured
  const [demoAuthenticated, setDemoAuthenticated] = useState(
    () => demoMode && sessionStorage.getItem(demoSessionKey) === demoLoginId,
  )
  const [session, setSession] = useState<Session | null>(null)
  const [membershipResult, setMembershipResult] = useState<{
    userId: string
    membership: ClinicMembership | null
    error: string | null
  } | null>(null)
  const [authLoading, setAuthLoading] = useState(supabaseConfigured)
  const [authError, setAuthError] = useState<string | null>(null)

  const currentMembershipResult =
    session && membershipResult?.userId === session.user.id
      ? membershipResult
      : null
  const membershipLoading = Boolean(session && !currentMembershipResult)

  useEffect(() => {
    if (!supabase) return

    let active = true
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setAuthError(null)
      setAuthLoading(false)
    })

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setAuthError(sessionError.message)
      setSession(data.session)
      setAuthLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !session) return

    let active = true
    const userId = session.user.id

    void (async () => {
      try {
        const { data, error: membershipError } = await client
          .from('clinic_members')
          .select('clinic_id, role')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle()

        if (!active) return

        if (membershipError) {
          setMembershipResult({
            userId,
            membership: null,
            error: `Could not verify clinic access: ${membershipError.message}`,
          })
        } else if (
          !data ||
          (data.role !== 'admin' && data.role !== 'doctor')
        ) {
          setMembershipResult({
            userId,
            membership: null,
            error: 'This account does not have an active clinic role.',
          })
          return
        }

        if (!data || (data.role !== 'admin' && data.role !== 'doctor')) {
          setMembershipResult({
            userId,
            membership: null,
            error: 'This account does not have an active clinic role.',
          })
          return
        }

        const { data: clinic, error: clinicError } = await client
          .from('clinics')
          .select('name, clinic_name_setup_complete')
          .eq('id', data.clinic_id)
          .maybeSingle()

        if (!active) return
        if (clinicError || !clinic || typeof clinic.name !== 'string') {
          setMembershipResult({
            userId,
            membership: null,
            error: `Could not load clinic details: ${clinicError?.message ?? 'Clinic was not found.'}`,
          })
          return
        }

        setMembershipResult({
          userId,
          membership: {
            clinicId: data.clinic_id,
            clinicName: clinic.name,
            clinicNameSetupComplete:
              clinic.clinic_name_setup_complete === true,
            role: data.role,
          },
          error: null,
        })
      } catch (membershipLoadError) {
        if (!active) return
        const message =
          membershipLoadError instanceof Error
            ? membershipLoadError.message
            : 'Unexpected clinic access error.'
        setMembershipResult({
          userId,
          membership: null,
          error: `Could not load clinic details: ${message}`,
        })
      }
    })()

    return () => {
      active = false
    }
  }, [session])

  const value = useMemo<ClinicAuthContextValue>(
    () => ({
      configured: supabaseConfigured,
      demoMode,
      demoAuthenticated,
      session,
      membership: currentMembershipResult?.membership ?? null,
      loading: authLoading || membershipLoading,
      error: authError ?? currentMembershipResult?.error ?? null,
      signIn: async (email, password) => {
        if (demoMode) {
          if (
            email.trim().toLowerCase() !== demoLoginId ||
            password !== demoPassword
          ) {
            throw new Error('Invalid demo ID or password.')
          }
          sessionStorage.setItem(demoSessionKey, demoLoginId)
          setDemoAuthenticated(true)
          return
        }

        if (!supabase) throw new Error('Supabase is not configured.')
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInError) throw signInError
      },
      requestPasswordReset: async (email) => {
        if (!supabase) throw new Error('Supabase is not configured.')

        const redirectUrl = new URL(import.meta.env.BASE_URL, window.location.origin)
        redirectUrl.searchParams.set('password-reset', '1')

        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: redirectUrl.toString() },
        )
        if (resetError) throw resetError
      },
      updatePassword: async (password) => {
        if (!supabase) throw new Error('Supabase is not configured.')

        const { error: updateError } = await supabase.auth.updateUser({
          password,
        })
        if (updateError) throw updateError
      },
      setClinicName: (name) => {
        if (!session) return
        setMembershipResult((current) => {
          if (!current || current.userId !== session.user.id || !current.membership) {
            return current
          }
          return {
            ...current,
            membership: {
              ...current.membership,
              clinicName: name,
              clinicNameSetupComplete: true,
            },
          }
        })
      },
      signOut: async () => {
        if (demoMode) {
          sessionStorage.removeItem(demoSessionKey)
          setDemoAuthenticated(false)
          return
        }

        if (!supabase) throw new Error('Supabase is not configured.')
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) throw signOutError
      },
    }),
    [
      authError,
      authLoading,
      currentMembershipResult,
      demoAuthenticated,
      demoMode,
      membershipLoading,
      session,
    ],
  )

  return (
    <ClinicAuthContext.Provider value={value}>
      {children}
    </ClinicAuthContext.Provider>
  )
}
