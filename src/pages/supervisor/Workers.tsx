import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronRight, Copy, Phone, RefreshCw, UserPlus } from 'lucide-react'
import { createWorker, listAssignments, listAttendance, listMyWorkers } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { fmtClock, todayISO } from '../../lib/format'
import { Avatar, EmptyState, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '../../components/ui'

/** Easy to read out loud: no 0/O, 1/l/I. */
function tempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('') + '#7'
}

const EMPTY = { employee_id: '', full_name: '', phone: '' }

function AddWorkerModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState(EMPTY)
  const [password, setPassword] = useState(tempPassword)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; name: string; password: string } | null>(null)
  const toast = useToast()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!f.employee_id.trim()) return setError('Enter an Employee ID for the worker.')
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(f.employee_id.trim())) return setError('Employee ID may only contain letters, numbers, dot, dash and underscore.')
    if (f.full_name.trim().length < 2) return setError("Enter the worker's full name.")
    if (password.length < 8) return setError('Password must be at least 8 characters.')
    setBusy(true)
    try {
      await createWorker({ ...f, employee_id: f.employee_id.trim(), full_name: f.full_name.trim(), password })
      setDone({ id: f.employee_id.trim(), name: f.full_name.trim(), password })
      onCreated()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    const text = `PestCare Field login\nEmployee ID: ${done.id}\nPassword: ${done.password}`
    return (
      <Modal title="Worker added" onClose={onClose}>
        <div className="space-y-4" data-testid="worker-created">
          <p className="flex items-center gap-2 font-semibold text-ok">
            <CheckCircle2 className="h-5 w-5" /> {done.name} can now sign in.
          </p>
          <dl className="space-y-2 rounded-2xl bg-char p-4 text-white">
            <div className="flex justify-between gap-3">
              <dt className="text-white/60">Employee ID</dt>
              <dd className="num font-semibold">{done.id}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-white/60">Temporary password</dt>
              <dd className="num font-semibold text-lime">{done.password}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted">This password is shown only once. Share it privately and ask the worker to change it from their Profile page after the first sign-in.</p>
          <div className="grid grid-cols-2 gap-3">
            <button
              className="btn btn-secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(text).then(() => toast('Login details copied.'), () => toast('Could not copy. Select and copy the text instead.', 'error'))
              }}
            >
              <Copy className="h-4 w-4" /> Copy details
            </button>
            <button className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Add worker" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        <Field label="Full name">
          <input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="off" />
        </Field>
        <Field label="Employee ID" hint="The worker types this to sign in. Letters, numbers, dot, dash or underscore.">
          <input className="input" value={f.employee_id} onChange={(e) => setF({ ...f, employee_id: e.target.value })} autoComplete="off" autoCapitalize="characters" />
        </Field>
        <Field label="Phone (optional)">
          <input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label="Temporary password" htmlFor="worker-temp-password" hint="Generated for you. You can change it. The worker should change it after signing in.">
          <div className="flex gap-2">
            <input id="worker-temp-password" className="input num flex-1" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
            <button type="button" className="btn btn-secondary" onClick={() => setPassword(tempPassword())} aria-label="Generate a new password" title="Generate a new password">
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </Field>
        <p className="text-sm text-muted">The worker will be added under your supervision.</p>
        <div className="flex justify-end gap-3">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Adding…' : 'Add worker'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function Workers() {
  const [adding, setAdding] = useState(false)
  const today = todayISO()
  const { data, loading, error, reload } = useAsync(async () => {
    const [workers, open, attendance] = await Promise.all([
      listMyWorkers(),
      listAssignments({ statuses: ['assigned', 'on_the_way', 'in_progress'] }),
      listAttendance({ from: today }),
    ])
    return { workers, open, attendance }
  }, [today])
  useRefreshOnNotification(reload)

  const statusOf = (id: string): { label: string; cls: string } => {
    const mine = (data?.open ?? []).filter((j) => j.worker_id === id)
    if (mine.some((j) => j.status === 'in_progress')) return { label: 'On a job', cls: 'bg-amber-50 text-amber-700 ring-amber-200' }
    if (mine.some((j) => j.status === 'on_the_way')) return { label: 'On the way', cls: 'bg-sky-50 text-sky-700 ring-sky-200' }
    if (mine.some((j) => j.assignment_date === today)) return { label: 'Assigned today', cls: 'bg-slate-100 text-slate-700 ring-slate-200' }
    return { label: 'Available', cls: 'bg-emerald-50 text-ok ring-emerald-200' }
  }

  return (
    <div>
      <PageHeader
        title="Workers"
        subtitle="Workers you are authorised to supervise."
        action={
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" /> Add Worker
          </button>
        }
      />
      {adding && <AddWorkerModal onClose={() => setAdding(false)} onCreated={reload} />}
      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && data.workers.length === 0 && <EmptyState title="No workers assigned to you yet" hint="Use Add Worker to create their logins." />}
      {data && data.workers.length > 0 && (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[2fr_1fr_1.3fr_1fr_1.2fr_1.2fr_auto] gap-4 border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted md:grid">
            <span>Worker</span>
            <span>ID</span>
            <span>Contact</span>
            <span>Open jobs</span>
            <span>Status</span>
            <span>Attendance</span>
            <span className="w-4" />
          </div>
          <ul className="divide-y divide-slate-100">
            {data.workers.map((w) => {
              const st = w.profile.active ? statusOf(w.profile_id) : { label: 'Inactive', cls: 'bg-slate-100 text-slate-500 ring-slate-200' }
              const count = data.open.filter((j) => j.worker_id === w.profile_id).length
              return (
                <li key={w.profile_id}>
                  <Link to={`/supervisor/workers/${w.profile_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 transition hover:bg-slate-50 md:grid md:grid-cols-[2fr_1fr_1.3fr_1fr_1.2fr_1.2fr_auto]">
                    <span className="flex items-center gap-3 font-semibold"><Avatar name={w.profile.full_name} size={38} />{w.profile.full_name}</span>
                    <span className="text-sm text-muted">{w.profile.employee_id}</span>
                    <span className="flex items-center gap-1.5 text-sm text-muted">
                      <Phone className="h-3.5 w-3.5" /> {w.profile.phone ?? '—'}
                    </span>
                    <span className="text-sm">{count} open</span>
                    <span>
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${st.cls}`}>{st.label}</span>
                    </span>
                    <span className="text-sm text-muted" data-testid={`attendance-${w.profile.employee_id}`}>
                      {(() => {
                        const r = data.attendance.find((x) => x.worker_id === w.profile_id && x.work_date === today)
                        if (!r) return w.profile.active ? 'Not checked in' : '—'
                        return r.check_out_at ? `Out ${fmtClock(r.check_out_at)}` : `In ${fmtClock(r.check_in_at)}`
                      })()}
                    </span>
                    <ChevronRight className="hidden h-4 w-4 text-muted md:block" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
