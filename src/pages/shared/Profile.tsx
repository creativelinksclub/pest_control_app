import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, LogOut } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { supabase } from '../../lib/supabase'
import { errMsg, useAsync } from '../../lib/hooks'
import { isMainSupervisor } from '../../lib/api'
import SupervisorAccounts from '../../components/SupervisorAccounts'
import { ErrorBox, Field, PageHeader, useToast } from '../../components/ui'

export default function Profile() {
  const { profile, signOut } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Workers see who their supervisor is (RLS lets them read it).
  const { data: supervisorName } = useAsync(async () => {
    if (!profile || profile.role !== 'worker') return null
    const { data: w } = await supabase.from('workers').select('supervisor_id').eq('profile_id', profile.id).maybeSingle()
    if (!w) return null
    const { data: s } = await supabase.from('profiles').select('full_name').eq('id', (w as { supervisor_id: string }).supervisor_id).maybeSingle()
    return (s as { full_name: string } | null)?.full_name ?? null
  }, [profile?.id])

  // Only a main supervisor (not one added from the app) may add other supervisors.
  const { data: isMain } = useAsync(async () => (profile?.role === 'supervisor' ? isMainSupervisor() : false), [profile?.id])

  if (!profile) return null

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (pw.length < 8) return setError('Password must be at least 8 characters.')
    if (pw !== pw2) return setError('Passwords do not match.')
    setBusy(true)
    try {
      const { error: err } = await supabase.auth.updateUser({ password: pw })
      if (err) throw new Error(err.message)
      setPw('')
      setPw2('')
      toast('Password updated.')
    } catch (e2) {
      setError(errMsg(e2))
    } finally {
      setBusy(false)
    }
  }

  const rows: [string, string][] = [
    ['Name', profile.full_name],
    ['Employee ID', profile.employee_id],
    ['Role', profile.role === 'supervisor' ? 'Supervisor' : 'Worker'],
    ['Contact number', profile.phone ?? '—'],
  ]
  if (profile.role === 'worker') rows.push(['Supervisor', supervisorName ?? '—'])

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Profile" />
      <div className="card divide-y divide-slate-100">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 px-5 py-3.5">
            <span className="text-sm text-muted">{k}</span>
            <span className="text-sm font-semibold">{v}</span>
          </div>
        ))}
      </div>

      <form onSubmit={changePassword} className="card mt-6 space-y-4 p-5">
        <h2 className="text-base font-semibold">Change password</h2>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Field label="New password">
          <input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
        <Field label="Confirm new password">
          <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </Field>
        <button className="btn btn-primary" disabled={busy || !pw}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Update password
        </button>
      </form>

      {isMain && <SupervisorAccounts />}

      <button
        className="btn btn-secondary mt-6 w-full"
        onClick={async () => {
          await signOut()
          nav('/')
        }}
      >
        <LogOut className="h-4 w-4" /> Log out
      </button>
    </div>
  )
}
