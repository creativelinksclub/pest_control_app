import { BrandPanel } from './RoleSelect'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react'
import { homePath, useAuth } from '../auth/AuthContext'
import { ErrorBox, Field, Spinner } from '../components/ui'
import { errMsg } from '../lib/hooks'
import type { Role } from '../lib/types'

export default function Login() {
  const { role } = useParams()
  const { profile, loading, signIn } = useAuth()
  const nav = useNavigate()
  const [employeeId, setEmployeeId] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (role !== 'supervisor' && role !== 'worker') return <Navigate to="/" replace />
  if (loading) return <Spinner />
  if (profile) return <Navigate to={homePath(profile.role)} replace />

  const chosen: Role = role
  const title = chosen === 'supervisor' ? 'Supervisor login' : 'Worker login'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!employeeId.trim() || !password) {
      setError('Enter your Employee ID and password.')
      return
    }
    setBusy(true)
    try {
      const p = await signIn(employeeId, password, chosen)
      nav(homePath(p.role), { replace: true })
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen">
      <BrandPanel />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Change role
        </Link>
        <form onSubmit={submit} className="card space-y-5 p-6 sm:p-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-muted">Use the Employee ID and password given to you by your administrator.</p>
          </div>

          {error && <ErrorBox>{error}</ErrorBox>}

          <Field label="Employee ID">
            <input
              className="input"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              placeholder="e.g. W001"
              autoFocus
            />
          </Field>

          <Field label="Password" htmlFor="login-password">
            <div className="relative">
              <input
                id="login-password"
                className="input pr-12"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </Field>

          <div className="text-right">
            <Link to="/forgot-password" className="text-sm font-medium text-brand hover:underline">
              Forgot password?
            </Link>
          </div>

          <button className="btn btn-primary btn-lg" disabled={busy}>
            {busy && <Loader2 className="h-5 w-5 animate-spin" />} Login
          </button>
        </form>
      </div>
      </div>
    </div>
  )
}
