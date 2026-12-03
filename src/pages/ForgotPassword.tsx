import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/hooks'
import { ErrorBox, Field, Notice } from '../components/ui'

export default function ForgotPassword() {
  const [employeeId, setEmployeeId] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!employeeId.trim()) return
    setBusy(true)
    setError('')
    try {
      const { error: err } = await supabase.rpc('request_password_reset', { p_employee_id: employeeId.trim() })
      if (err) throw new Error(err.message)
      setDone(true)
    } catch (e2) {
      setError(errMsg(e2))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Back to login
        </Link>
        <div className="card space-y-5 p-6 sm:p-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Forgot password</h1>
            <p className="mt-1 text-sm text-muted">Passwords are reset by your administrator. Enter your Employee ID to send them a request.</p>
          </div>
          {done ? (
            <Notice tone="ok">If that Employee ID exists, a reset request has been sent. Your administrator will give you a new password.</Notice>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              {error && <ErrorBox>{error}</ErrorBox>}
              <Field label="Employee ID">
                <input className="input" autoCapitalize="none" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} />
              </Field>
              <button className="btn btn-primary btn-lg" disabled={busy}>
                {busy && <Loader2 className="h-5 w-5 animate-spin" />} Send request
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
