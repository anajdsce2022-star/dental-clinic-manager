import { createContext } from 'react'
import type { ClinicAuthContextValue } from './clinicAuthTypes'

export const ClinicAuthContext =
  createContext<ClinicAuthContextValue | null>(null)
