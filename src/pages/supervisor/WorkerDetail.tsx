import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { ArrowLeft, Camera, Copy, KeyRound, Phone, RefreshCw, UserCheck, UserX } from 'lucide-react'
import { listAssignments, listAttendance, listMyWorkers, manageWorker } from '../../lib/api'
import { errMsg, useAsync } from '../../lib/hooks'
import { tempPassword } from '../../lib/password'
import { addDays, fmtClock, fmtDate, fmtDuration, fmtTime, todayISO } from '../../lib/format'
import type { Assignment } from '../../lib/types'
import { EmptyState, ErrorBox, Field, Modal, Notice, Spinner, StatusBadge, useToast } from '../../components/ui'

function JobList({ title, jobs, empty, photos }: { title: string; jobs: Assignment[]; empty: string; photos?: boolean }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {jobs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-muted">{empty}</p>
      ) : (
        <div className="card divide-y divide-slate-100">
          {jobs.map((j) => (
            <Link key={j.id} to={`/supervisor/jobs/${j.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-slate-50">
              <div className="min-w-0">
                <p className="font-semibold">
                  {j.task_type}
                  {j.customer_name ? <span className="font-normal text-muted"> · {j.customer_name}</span> : null}
                </p>
                <p className="mt-0.5 truncate text-sm text-muted">
                  {fmtDate(j.assignment_date)} · {fmtTime(j.reporting_time)}
                  {j.completed_at ? ` · done ${fmtClock(j.completed_at)}` : ''} · {j.address}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {photos && (
                  <span className="flex items-center gap-1 text-sm font-semibold text-brand">
                    <Camera className="h-4 w-4" /> Before / After
                  </span>
                )}
                <StatusBadge status={j.status} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}


/** Reset the worker's password, and switch the worker's login off or on. */
function ManageLogin({ workerId, name, employeeId, active, onChanged }: { workerId: string; name: string; employeeId: string; active: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [mode, setMode] = useState<null | 'reset' | 'deactivate'>(null)
  const [password, setPassword] = useState(tempPassword)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [newPassword, setNewPassword] = useState<string | null>(null)

  const close = () => {
    setMode(null)
    setError('')
    setNewPassword(null)
    setPassword(tempPassword())
  }
  const run = async (action: 'reset_password' | 'deactivate' | 'reactivate') => {
    setBusy(true)
    setError('')
    try {
      if (action === 'reset_password') {
        if (password.length < 8) throw new Error('Password must be at least 8 characters.')
        await manageWorker(workerId, action, password)
        setNewPassword(password)
      } else {
        await manageWorker(workerId, action)
        toast(action === 'deactivate' ? `${name} was deactivated. They can no longer sign in.` : `${name} was reactivated.`, 'success')
        close()
      }
      onChanged()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-5" data-testid="manage-login">
      <h2 className="text-lg font-semibold">Login and access</h2>
      <p className="mt-1 text-sm text-muted">
        {active ? 'This worker can sign in and receive jobs.' : 'This worker is deactivated: they cannot sign in and are not offered new jobs. Their past work stays in your records.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-secondary" onClick={() => setMode('reset')}>
          <KeyRound className="h-4 w-4" /> Reset password
        </button>
        {active ? (
          <button className="btn btn-secondary !text-bad" onClick={() => setMode('deactivate')}>
            <UserX className="h-4 w-4" /> Deactivate worker
          </button>
        ) : (
          <button className="btn btn-primary" disabled={busy} onClick={() => void run('reactivate')}>
            <UserCheck className="h-4 w-4" /> Reactivate worker
          </button>
        )}
      </div>
      {!active && error && <div className="mt-3"><ErrorBox>{error}</ErrorBox></div>}

      {mode === 'reset' && (
        <Modal title={`Reset password for ${name}`} onClose={close}>
          {newPassword ? (
            <div className="space-y-4">
              <Notice tone="ok">Password changed. Give these details to the worker. They are shown only once.</Notice>
              <dl className="rounded-xl bg-char p-4 text-sm text-white">
                <dt className="text-white/60">Employee ID</dt>
                <dd className="num mb-2 text-lg font-semibold">{employeeId}</dd>
                <dt className="text-white/60">New password</dt>
                <dd className="num text-lg font-semibold">{newPassword}</dd>
              </dl>
              <div className="flex justify-end gap-3">
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(`PestCare Field login\nEmployee ID: ${employeeId}\nPassword: ${newPassword}`)
                    toast('Login details copied', 'success')
                  }}
                >
                  <Copy className="h-4 w-4" /> Copy details
                </button>
                <button className="btn btn-primary" onClick={close}>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                void run('reset_password')
              }}
            >
              {error && <ErrorBox>{error}</ErrorBox>}
              <Field label="New temporary password" htmlFor="reset-password" hint="Generated for you. You can change it. The worker should change it after signing in.">
                <div className="flex gap-2">
                  <input id="reset-password" className="input num flex-1" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
                  <button type="button" className="btn btn-secondary" aria-label="Generate a new password" onClick={() => setPassword(tempPassword())}>
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </Field>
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

      {mode === 'deactivate' && (
        <Modal title={`Deactivate ${name}?`} onClose={close}>
          <div className="space-y-4">
            {error && <ErrorBox>{error}</ErrorBox>}
            <p className="text-sm text-muted">
              {name} will not be able to sign in, and will not appear when you assign jobs. Their past jobs, photos and attendance stay in your records. You can reactivate them later.
            </p>
            <div className="flex justify-end gap-3">
              <button className="btn btn-secondary" onClick={close}>
                Keep active
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={() => void run('deactivate')}>
                {busy ? 'Deactivating…' : 'Deactivate worker'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}

export default function WorkerDetail() {
  const { id = '' } = useParams()
  const today = todayISO()
  const { data, loading, error, reload } = useAsync(async () => {
    const [workers, jobs, attendance] = await Promise.all([
      listMyWorkers(),
      listAssignments({ workerId: id, newestFirst: true, limit: 300 }),
      listAttendance({ workerId: id, from: addDays(today, -30) }),
    ])
    const worker = workers.find((w) => w.profile_id === id) ?? null
    return { worker, jobs, attendance }
  }, [id])

  if (loading && !data) return <Spinner />
  if (error) return <ErrorBox>{error}</ErrorBox>
  if (!data?.worker) return <ErrorBox>You are not authorised to view this worker.</ErrorBox>

  const { worker, jobs, attendance } = data
  const todays = jobs.filter((j) => j.assignment_date === today && j.status !== 'cancelled').sort((a, b) => a.reporting_time.localeCompare(b.reporting_time))
  const upcoming = jobs
    .filter((j) => j.assignment_date >= addDays(today, 1) && j.status !== 'cancelled')
    .sort((a, b) => (a.assignment_date + a.reporting_time).localeCompare(b.assignment_date + b.reporting_time))
  const completed = jobs.filter((j) => j.status === 'completed' || j.status === 'awaiting_review')

  return (
    <div className="space-y-8">
      <div>
        <Link to="/supervisor/workers" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Workers
        </Link>
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {worker.profile.full_name}
              {!worker.profile.active && <span className="ml-3 rounded-full bg-slate-100 px-3 py-1 align-middle text-xs font-semibold text-slate-500 ring-1 ring-slate-200">Inactive</span>}
            </h1>
            <p className="mt-1 text-sm text-muted">Employee ID {worker.profile.employee_id}</p>
          </div>
          <p className="flex items-center gap-2 text-sm">
            <Phone className="h-4 w-4 text-muted" /> {worker.profile.phone ?? 'No contact number'}
          </p>
        </div>
      </div>

      <ManageLogin workerId={worker.profile_id} name={worker.profile.full_name} employeeId={worker.profile.employee_id} active={worker.profile.active} onChanged={reload} />

      <section>
        <h2 className="mb-3 text-lg font-semibold">Attendance (last 30 days)</h2>
        {attendance.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-muted">No attendance recorded yet.</p>
        ) : (
          <div className="card overflow-hidden" data-testid="attendance-table">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-3 font-semibold sm:px-5">Date</th>
                  <th className="px-3 py-3 font-semibold sm:px-5">Check in</th>
                  <th className="px-3 py-3 font-semibold sm:px-5">Check out</th>
                  <th className="px-3 py-3 font-semibold sm:px-5">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-3 font-medium sm:px-5">{fmtDate(r.work_date)}</td>
                    <td className="px-3 py-3 sm:px-5">{fmtClock(r.check_in_at)}</td>
                    <td className="px-3 py-3 sm:px-5">{r.check_out_at ? fmtClock(r.check_out_at) : <span className="text-ok">On duty</span>}</td>
                    <td className="px-3 py-3 sm:px-5">{fmtDuration(r.check_in_at, r.check_out_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <JobList title="Today's Assignments" jobs={todays} empty="Nothing assigned for today." />
      <JobList title="Upcoming Assignments" jobs={upcoming} empty="No upcoming assignments." />
      <JobList title="Completed Jobs" jobs={completed} empty="No completed jobs yet." photos />
      {jobs.length === 0 && <EmptyState title="No assignments yet" />}
    </div>
  )
}
