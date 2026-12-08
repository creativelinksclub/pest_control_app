import { useState } from 'react'
import type { FormEvent } from 'react'
import { Copy, KeyRound, RefreshCw, UserCheck, UserPlus, UserX } from 'lucide-react'
import { createSupervisor, listAddedSupervisors, manageSupervisor } from '../lib/api'
import type { AddedSupervisor } from '../lib/api'
import { errMsg, useAsync } from '../lib/hooks'
import { tempPassword } from '../lib/password'
import { ErrorBox, Field, Modal, Notice, Spinner, useToast } from './ui'

type Dialog = { kind: 'add' } | { kind: 'reset' | 'deactivate'; s: AddedSupervisor } | null

function Credentials({ employeeId, password, label, onDone }: { employeeId: string; password: string; label: string; onDone: () => void }) {
  const toast = useToast()
  return (
    <div className="space-y-4" data-testid="supervisor-credentials">
      <Notice tone="ok">{label} Give these details to them privately. They are shown only once.</Notice>
      <dl className="rounded-xl bg-char p-4 text-sm text-white">
        <dt className="text-white/60">Employee ID</dt>
        <dd className="num mb-2 text-lg font-semibold">{employeeId}</dd>
        <dt className="text-white/60">Temporary password</dt>
        <dd className="num text-lg font-semibold">{password}</dd>
      </dl>
      <div className="flex justify-end gap-3">
        <button
          className="btn btn-secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(`PestCare Field login\nEmployee ID: ${employeeId}\nPassword: ${password}`)
            toast('Login details copied', 'success')
          }}
        >
          <Copy className="h-4 w-4" /> Copy details
        </button>
        <button className="btn btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}

function PasswordField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Temporary password" htmlFor={id} hint="Generated for you. You can change it. They should change it after signing in.">
      <div className="flex gap-2">
        <input id={id} className="input num flex-1" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
        <button type="button" className="btn btn-secondary" aria-label="Generate a new password" onClick={() => onChange(tempPassword())}>
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>
    </Field>
  )
}

/** Shown on the Profile page of a main supervisor: add other supervisors and manage the ones they added. */
export default function SupervisorAccounts() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(listAddedSupervisors, [])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [f, setF] = useState({ employee_id: '', full_name: '', phone: '' })
  const [password, setPassword] = useState(tempPassword)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [issued, setIssued] = useState<{ id: string; password: string; label: string } | null>(null)

  const close = () => {
    setDialog(null)
    setFormError('')
    setIssued(null)
    setF({ employee_id: '', full_name: '', phone: '' })
    setPassword(tempPassword())
  }

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setFormError('')
    const id = f.employee_id.trim()
    if (!id) return setFormError('Enter an Employee ID for the supervisor.')
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(id)) return setFormError('Employee ID may only contain letters, numbers, dot, dash and underscore.')
    if (f.full_name.trim().length < 2) return setFormError("Enter the supervisor's full name.")
    if (password.length < 8) return setFormError('Password must be at least 8 characters.')
    setBusy(true)
    try {
      await createSupervisor({ employee_id: id, full_name: f.full_name.trim(), phone: f.phone.trim(), password })
      setIssued({ id, password, label: `${f.full_name.trim()} can now sign in as a supervisor.` })
      reload()
    } catch (err) {
      setFormError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  const act = async (s: AddedSupervisor, action: 'reset_password' | 'deactivate' | 'reactivate') => {
    setBusy(true)
    setFormError('')
    try {
      if (action === 'reset_password') {
        if (password.length < 8) throw new Error('Password must be at least 8 characters.')
        await manageSupervisor(s.profile_id, action, password)
        setIssued({ id: s.employee_id, password, label: 'Password changed.' })
      } else {
        await manageSupervisor(s.profile_id, action)
        toast(action === 'deactivate' ? `${s.full_name} was deactivated. They can no longer sign in.` : `${s.full_name} was reactivated.`, 'success')
        close()
      }
      reload()
    } catch (err) {
      setFormError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card mt-6 p-5" data-testid="supervisor-accounts">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Supervisor accounts</h2>
          <p className="mt-1 text-sm text-muted">Add other supervisors. Each has their own workers, customers and jobs, and cannot see yours.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setDialog({ kind: 'add' })}>
          <UserPlus className="h-4 w-4" /> Add supervisor
        </button>
      </div>

      {loading && !data && <Spinner />}
      {error && <div className="mt-3"><ErrorBox>{error}</ErrorBox></div>}
      {data && data.length === 0 && <p className="mt-4 text-sm text-muted">You have not added any supervisors yet.</p>}
      {data && data.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {data.map((s) => (
            <li key={s.profile_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid={`sup-${s.employee_id}`}>
              <div className="min-w-0">
                <p className="font-semibold">
                  {s.full_name} <span className="num ml-1 text-sm font-normal text-muted">{s.employee_id}</span>
                  {!s.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">Inactive</span>}
                </p>
                <p className="text-sm text-muted">
                  {s.worker_count} active {s.worker_count === 1 ? 'worker' : 'workers'} · {s.open_jobs} open {s.open_jobs === 1 ? 'job' : 'jobs'}
                </p>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-secondary" onClick={() => setDialog({ kind: 'reset', s })}>
                  <KeyRound className="h-4 w-4" /> Reset password
                </button>
                {s.active ? (
                  <button className="btn btn-secondary !text-bad" onClick={() => setDialog({ kind: 'deactivate', s })}>
                    <UserX className="h-4 w-4" /> Deactivate
                  </button>
                ) : (
                  <button className="btn btn-primary" disabled={busy} onClick={() => void act(s, 'reactivate')}>
                    <UserCheck className="h-4 w-4" /> Reactivate
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.some((s) => !s.active) && formError && dialog === null && <div className="mt-3"><ErrorBox>{formError}</ErrorBox></div>}

      {dialog?.kind === 'add' && (
        <Modal title="Add supervisor" onClose={close}>
          {issued ? (
            <Credentials employeeId={issued.id} password={issued.password} label={issued.label} onDone={close} />
          ) : (
            <form onSubmit={add} className="space-y-4">
              {formError && <ErrorBox>{formError}</ErrorBox>}
              <Field label="Full name" htmlFor="sup-name">
                <input id="sup-name" className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="off" />
              </Field>
              <Field label="Employee ID" htmlFor="sup-id" hint="They type this to sign in. Letters, numbers, dot, dash or underscore.">
                <input id="sup-id" className="input" value={f.employee_id} onChange={(e) => setF({ ...f, employee_id: e.target.value })} autoComplete="off" autoCapitalize="characters" />
              </Field>
              <Field label="Phone (optional)" htmlFor="sup-phone">
                <input id="sup-phone" className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              </Field>
              <PasswordField id="sup-password" value={password} onChange={setPassword} />
              <div className="flex justify-end gap-3">
                <button type="button" className="btn btn-secondary" onClick={close}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Adding…' : 'Add supervisor'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {dialog?.kind === 'reset' && (
        <Modal title={`Reset password for ${dialog.s.full_name}`} onClose={close}>
          {issued ? (
            <Credentials employeeId={issued.id} password={issued.password} label={issued.label} onDone={close} />
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                void act(dialog.s, 'reset_password')
              }}
            >
              {formError && <ErrorBox>{formError}</ErrorBox>}
              <PasswordField id="sup-reset-password" value={password} onChange={setPassword} />
              <div className="flex justify-end gap-3">
                <button type="button" className="btn btn-secondary" onClick={close}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Reset password'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {dialog?.kind === 'deactivate' && (
        <Modal title={`Deactivate ${dialog.s.full_name}?`} onClose={close}>
          <div className="space-y-4">
            {formError && <ErrorBox>{formError}</ErrorBox>}
            <p className="text-sm text-muted">
              {dialog.s.full_name} will not be able to sign in. Their past jobs and records stay. This is refused while they still have active workers or open jobs. You can reactivate them later.
            </p>
            <div className="flex justify-end gap-3">
              <button className="btn btn-secondary" onClick={close}>
                Keep active
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={() => void act(dialog.s, 'deactivate')}>
                {busy ? 'Deactivating…' : 'Deactivate supervisor'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
