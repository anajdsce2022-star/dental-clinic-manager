import { useContext } from 'react'
import { ClinicAuthContext } from './clinicAuthContext'

export function useClinicAuth() {
  const context = useContext(ClinicAuthContext)
  if (!context) {
    throw new Error('useClinicAuth must be used within ClinicAuthProvider.')
  }
  return context
}
