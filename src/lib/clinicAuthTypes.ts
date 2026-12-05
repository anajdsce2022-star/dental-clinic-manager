import type { Session } from '@supabase/supabase-js'

export type ClinicRole = 'admin' | 'doctor'

export type ClinicMembership = {
  clinicId: string
  clinicName: string
  clinicNameSetupComplete: boolean
  role: ClinicRole
}

export type ClinicAuthContextValue = {
  configured: boolean
  demoMode: boolean
  demoAuthenticated: boolean
  session: Session | null
  membership: ClinicMembership | null
  loading: boolean
  error: string | null
  signIn: (email: string, password: string) => Promise<void>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  setClinicName: (name: string) => void
  signOut: () => Promise<void>
}
