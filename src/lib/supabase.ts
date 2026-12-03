import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const SUPABASE_URL = url ?? ''
export const SUPABASE_KEY = key ?? ''
export const configured = Boolean(url && key)

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** Employee IDs are mapped to an internal login email. The ID itself is what people type. */
export function employeeEmail(employeeId: string): string {
  const domain = import.meta.env.VITE_EMPLOYEE_EMAIL_DOMAIN || 'example.com'
  return `${employeeId.trim().toLowerCase()}@${domain}`
}
