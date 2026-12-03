import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Camera, Phone } from 'lucide-react'
import { listAssignments, listAttendance, listMyWorkers } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { addDays, fmtClock, fmtDate, fmtDuration, fmtTime, todayISO } from '../../lib/format'
import type { Assignment } from '../../lib/types'
import { EmptyState, ErrorBox, Spinner, StatusBadge } from '../../components/ui'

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

export default function WorkerDetail() {
  const { id = '' } = useParams()
  const today = todayISO()
  const { data, loading, error } = useAsync(async () => {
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
            <h1 className="text-2xl font-semibold tracking-tight">{worker.profile.full_name}</h1>
            <p className="mt-1 text-sm text-muted">Employee ID {worker.profile.employee_id}</p>
          </div>
          <p className="flex items-center gap-2 text-sm">
            <Phone className="h-4 w-4 text-muted" /> {worker.profile.phone ?? 'No contact number'}
          </p>
        </div>
      </div>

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
