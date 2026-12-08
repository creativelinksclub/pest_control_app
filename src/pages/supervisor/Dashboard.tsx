import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardList, Clock, MapPin, Phone, Plus, UserCheck, X } from 'lucide-react'
import { listAssignments, listAttendance, listMyWorkers } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { addDays, fmtDate, fmtDuration, fmtTime, greeting, isOverdue, mapsDirectionsUrl, STATUS_LABEL, telUrl, todayISO } from '../../lib/format'
import { useAuth } from '../../auth/AuthContext'
import type { Assignment, JobStatus } from '../../lib/types'
import { Avatar, EmptyState, ErrorBox, Notice, OverdueBadge, JobIcon, PageHeader, PriorityBadge, SeriesBadge, Spinner, StatCard, StatusBadge, TimeChip } from '../../components/ui'

const BAR_STATUS: { status: JobStatus; color: string }[] = [
  { status: 'completed', color: '#16865B' },
  { status: 'awaiting_review', color: '#7C5CD6' },
  { status: 'in_progress', color: '#D99127' },
  { status: 'on_the_way', color: '#2B90C8' },
  { status: 'assigned', color: '#94A3B8' },
  { status: 'issue_reported', color: '#D84B4B' },
]

/** Last 7 days: planned vs. finished jobs per day. Values are printed so the chart never relies on colour alone. */
function WeekChart({ jobs, today }: { jobs: Assignment[]; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  const rows = days.map((d) => {
    const day = jobs.filter((j) => j.assignment_date === d && j.status !== 'cancelled')
    return { d, planned: day.length, done: day.filter((j) => j.status === 'completed' || j.status === 'awaiting_review').length }
  })
  const max = Math.max(1, ...rows.map((r) => r.planned))
  const summary = rows.map((r) => `${fmtDate(r.d, { weekday: 'short' })}: ${r.done} of ${r.planned} done`).join(', ')
  return (
    <div>
      <div role="img" aria-label={`Jobs per day for the last 7 days. ${summary}`} className="flex h-40 items-end gap-3">
        {rows.map((r) => (
          <div key={r.d} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="num text-[11px] font-semibold text-muted">{r.planned ? `${r.done}/${r.planned}` : ''}</span>
            <div className="relative flex w-full flex-1 items-end justify-center">
              <div className="w-full max-w-[34px] rounded-t-md bg-slate-200" style={{ height: `${(r.planned / max) * 100}%`, minHeight: r.planned ? 4 : 0 }}>
                <div className="w-full rounded-t-md bg-ok" style={{ height: r.planned ? `${(r.done / r.planned) * 100}%` : 0 }} />
              </div>
            </div>
            <span className={`text-[11px] ${r.d === today ? 'font-bold text-ink' : 'text-muted'}`}>{fmtDate(r.d, { weekday: 'short' })}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Planned</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-ok" /> Finished</span>
      </div>
    </div>
  )
}

function StatusBar({ jobs }: { jobs: Assignment[] }) {
  const live = jobs.filter((j) => j.status !== 'cancelled')
  const counts = BAR_STATUS.map((b) => ({ ...b, n: live.filter((j) => j.status === b.status).length })).filter((b) => b.n > 0)
  if (live.length === 0) return <p className="text-sm text-muted">No jobs today.</p>
  return (
    <div>
      <div role="img" aria-label={counts.map((c) => `${STATUS_LABEL[c.status]}: ${c.n}`).join(', ')} className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        {counts.map((c) => (
          <div key={c.status} style={{ width: `${(c.n / live.length) * 100}%`, background: c.color }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {counts.map((c) => (
          <li key={c.status} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-muted"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.color }} /> {STATUS_LABEL[c.status]}</span>
            <span className="num font-semibold">{c.n}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Filter = 'all' | 'assigned' | 'in_progress' | 'review' | 'done' | 'issues' | 'overdue'
const FILTERS: { key: Filter; label: string; test: (j: Assignment) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'assigned', label: 'Assigned', test: (j) => j.status === 'assigned' || j.status === 'on_the_way' },
  { key: 'in_progress', label: 'In progress', test: (j) => j.status === 'in_progress' },
  { key: 'review', label: 'To review', test: (j) => j.status === 'awaiting_review' },
  { key: 'done', label: 'Done', test: (j) => j.status === 'completed' },
  { key: 'issues', label: 'Issues', test: (j) => j.status === 'issue_reported' },
  { key: 'overdue', label: 'Overdue', test: (j) => isOverdue(j) },
]

/** Dark detail panel for the job selected in the list: key figures at a glance, full page one click away. */
function JobPanel({ job, onClose }: { job: Assignment; onClose: () => void }) {
  const end = job.completed_at ?? (job.started_at ? new Date().toISOString() : null)
  return (
    <aside className="card card-dark rounded-3xl p-5" data-testid="job-panel" aria-label="Selected job">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-lime">{job.task_type}</p>
          <p className="mt-1 truncate text-lg font-semibold">{job.customer_name ?? job.worker?.full_name}</p>
        </div>
        <button onClick={onClose} className="rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Close job panel">
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="num mt-4 text-5xl font-semibold tracking-tight">{fmtTime(job.reporting_time)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <StatusBadge status={job.status} />
        {isOverdue(job) && <OverdueBadge />}
        <PriorityBadge priority={job.priority} />
        <SeriesBadge no={job.series_no} total={job.series_total} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-white/5 p-3">
          <dt className="text-xs text-white/55">Worker</dt>
          <dd className="mt-0.5 font-semibold">{job.worker?.full_name ?? '—'}</dd>
        </div>
        <div className="rounded-2xl bg-white/5 p-3">
          <dt className="text-xs text-white/55">Date</dt>
          <dd className="mt-0.5 font-semibold">{fmtDate(job.assignment_date, { day: 'numeric', month: 'short' })}</dd>
        </div>
        <div className="rounded-2xl bg-white/5 p-3">
          <dt className="text-xs text-white/55">Time on site</dt>
          <dd className="num mt-0.5 font-semibold">{fmtDuration(job.started_at, end)}</dd>
        </div>
        <div className="rounded-2xl bg-white/5 p-3">
          <dt className="text-xs text-white/55">Customer phone</dt>
          <dd className="mt-0.5 font-semibold">
            {job.customer_phone ? (
              <a href={telUrl(job.customer_phone)} className="inline-flex items-center gap-1 text-lime">
                <Phone className="h-3.5 w-3.5" /> {job.customer_phone}
              </a>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-4 flex items-start gap-2 text-sm text-white/75">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-lime" /> {job.address}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Link to={`/supervisor/jobs/${job.id}`} className="btn bg-lime text-char hover:bg-white">
          Open full job
        </Link>
        <a href={mapsDirectionsUrl(job.latitude, job.longitude, job.address)} target="_blank" rel="noreferrer" className="btn border border-white/25 text-white hover:bg-white/10">
          Directions
        </a>
      </div>
    </aside>
  )
}

export default function SupervisorDashboard() {
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { profile } = useAuth()
  const today = todayISO()
  const { data, loading, error, reload } = useAsync(async () => {
    const [workers, week, open, attendance] = await Promise.all([
      listMyWorkers(),
      listAssignments({ from: addDays(today, -6), to: today }),
      listAssignments({ statuses: ['assigned', 'on_the_way', 'in_progress', 'awaiting_review', 'issue_reported'], limit: 300 }),
      listAttendance({ from: today }),
    ])
    return { workers, week, open, attendance }
  }, [today])
  useRefreshOnNotification(reload)

  const jobs = (data?.week ?? []).filter((j) => j.assignment_date === today)
  const live = jobs.filter((j) => j.status !== 'cancelled')
  const pending = live.filter((j) => ['assigned', 'on_the_way', 'in_progress', 'issue_reported'].includes(j.status)).length
  const completed = live.filter((j) => j.status === 'completed').length
  const awaiting = live.filter((j) => j.status === 'awaiting_review').length
  const activeWorkers = (data?.workers ?? []).filter((w) => w.profile.active)
  const onDuty = activeWorkers.filter((w) => data?.attendance.some((a) => a.worker_id === w.profile_id && !a.check_out_at)).length

  const shown = jobs.filter((j) => FILTERS.find((f) => f.key === filter)!.test(j))
  const selected = jobs.find((j) => j.id === selectedId) ?? null
  const attention = (data?.open ?? [])
    .filter((j) => isOverdue(j) || j.status === 'issue_reported' || j.status === 'awaiting_review')
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || (a.assignment_date + a.reporting_time).localeCompare(b.assignment_date + b.reporting_time))
  const overdueCount = (data?.open ?? []).filter((j) => isOverdue(j)).length
  const dayCounts = (fn: (j: Assignment) => boolean) => Array.from({ length: 7 }, (_, i) => (data?.week ?? []).filter((j) => j.assignment_date === addDays(today, i - 6) && j.status !== 'cancelled' && fn(j)).length)
  const plannedSpark = dayCounts(() => true)
  const doneSpark = dayCounts((j) => j.status === 'completed' || j.status === 'awaiting_review')
  const firstName = profile?.full_name.split(' ')[0] ?? ''

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        action={
          <Link to="/supervisor/assign" className="btn btn-primary px-5 py-3">
            <Plus className="h-5 w-5" /> Assign New Task
          </Link>
        }
      />

      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}

      {data && (
        <div className="space-y-6">
          <div className="hero p-5 sm:p-6" data-testid="greeting-banner">
            <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm text-white/70">{greeting()}</p>
                <p className="mt-0.5 text-2xl font-semibold tracking-tight text-white">{firstName}, here is your day</p>
                <p className="mt-2 text-sm text-white/80">
                  {live.length === 0 ? 'Nothing is scheduled yet.' : `${live.length} job${live.length > 1 ? 's' : ''} today`}
                  {overdueCount > 0 ? ` · ${overdueCount} overdue` : ''}
                  {awaiting > 0 ? ` · ${awaiting} awaiting review` : ''}
                  {` · ${onDuty} of ${activeWorkers.length} workers on duty`}
                </p>
              </div>
              <div className="flex -space-x-2" aria-label="Team on duty">
                {activeWorkers.slice(0, 5).map((w) => {
                  const on = data.attendance.some((a) => a.worker_id === w.profile_id && !a.check_out_at)
                  return (
                    <span key={w.profile_id} title={`${w.profile.full_name}${on ? ' (on duty)' : ''}`} className="relative rounded-full ring-2 ring-char">
                      <Avatar name={w.profile.full_name} size={34} tone="light" />
                      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-char ${on ? 'bg-brand-light' : 'bg-slate-400'}`} />
                    </span>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard label="Total Workers" value={activeWorkers.length} icon={UserCheck} sub={`${onDuty} on duty today`} />
            <StatCard label="Today's Assigned Jobs" value={live.length} icon={ClipboardList} spark={plannedSpark} trend={{ delta: live.length - plannedSpark[5] }} />
            <StatCard label="Pending Jobs" value={pending} tone="warn" icon={Clock} />
            <StatCard label="Overdue" value={overdueCount} tone={overdueCount ? 'bad' : undefined} icon={AlertTriangle} sub={overdueCount ? 'Not started on time' : 'Nothing late'} />
            <StatCard label="Completed Jobs" value={completed} tone="ok" icon={CheckCircle2} spark={doneSpark} trend={{ delta: completed + awaiting - doneSpark[5] }} sub={awaiting ? `${awaiting} awaiting review` : undefined} />
          </div>

          {data.open.some((j) => j.status === 'awaiting_review') && (
            <Notice tone="info">
              {data.open.filter((j) => j.status === 'awaiting_review').length} job{data.open.filter((j) => j.status === 'awaiting_review').length > 1 ? 's are' : ' is'} waiting for your review.{' '}
              <Link to="/supervisor/completed" className="font-semibold underline">
                Review now
              </Link>
            </Notice>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="min-w-0 lg:col-span-2">
              <h2 className="mb-3 text-base font-semibold">Today's Work</h2>
              {jobs.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter today's jobs">
                  {FILTERS.map((f) => {
                    const n = jobs.filter(f.test).length
                    if (f.key !== 'all' && n === 0) return null
                    const on = filter === f.key
                    return (
                      <button
                        key={f.key}
                        onClick={() => setFilter(f.key)}
                        aria-pressed={on}
                        className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${on ? 'border-char bg-char text-white' : 'border-char/25 text-ink hover:bg-char/5'}`}
                      >
                        {f.label} <span className={`num ${on ? 'text-lime' : 'text-muted'}`}>{n}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {jobs.length === 0 ? (
                <EmptyState title="No jobs assigned for today" hint="Assign a task to get your team moving.">
                  <Link to="/supervisor/assign" className="btn btn-primary">
                    Assign New Task
                  </Link>
                </EmptyState>
              ) : (
                <div className="card overflow-hidden">
                  <ul className="divide-y divide-line">
                    {shown.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">No jobs match this filter.</li>}
                    {shown.map((j) => {
                      const late = isOverdue(j)
                      const on = j.id === selectedId
                      return (
                        <li key={j.id}>
                          <button
                            onClick={() => setSelectedId(on ? null : j.id)}
                            aria-pressed={on}
                            className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-black/5 ${on ? 'bg-brand-soft shadow-[inset_4px_0_0_0_#0B8A55]' : late ? 'shadow-[inset_4px_0_0_0_#D64545]' : ''}`}
                          >
                            <JobIcon status={j.status} overdue={late} />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-semibold">{j.worker?.full_name ?? '—'}</span>
                                <PriorityBadge priority={j.priority} />
                                <SeriesBadge no={j.series_no} total={j.series_total} />
                              </span>
                              <span className="mt-0.5 block truncate text-sm text-muted">
                                {j.task_type}
                                {j.customer_name ? ` · ${j.customer_name}` : ''}
                              </span>
                              <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
                                <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{j.address}</span>
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1.5">
                              <TimeChip time={fmtTime(j.reporting_time)} late={late} />
                              <span className="flex flex-wrap justify-end gap-1">
                                <StatusBadge status={j.status} />
                                {late && <OverdueBadge />}
                              </span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </section>

            <section className="min-w-0 space-y-6">
              {selected && <JobPanel job={selected} onClose={() => setSelectedId(null)} />}
              <div>
              <h2 className="mb-3 text-base font-semibold">Needs attention</h2>
              {attention.length === 0 ? (
                <div className="card px-5 py-8 text-center text-sm text-muted">All clear. Nothing is late or waiting for you.</div>
              ) : (
                <ul className="space-y-2" data-testid="attention-list">
                  {attention.slice(0, 6).map((j) => {
                    const late = isOverdue(j)
                    return (
                      <li key={j.id}>
                        <Link to={`/supervisor/jobs/${j.id}`} className={`card flex items-center gap-3 p-3 transition hover:shadow-pop ${late ? 'border-l-4 border-l-bad' : 'border-l-4 border-l-violet-400'}`}>
                          <JobIcon status={j.status} overdue={late} size={40} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{j.worker?.full_name}</p>
                            <p className="truncate text-xs text-muted">{j.task_type}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                              {late ? <OverdueBadge /> : <StatusBadge status={j.status} />}
                              <span className="text-xs text-muted">
                                {fmtDate(j.assignment_date, { day: 'numeric', month: 'short' })} · {fmtTime(j.reporting_time)}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="card min-w-0 p-5 lg:col-span-2">
              <h2 className="mb-4 text-base font-semibold">Last 7 days</h2>
              <WeekChart jobs={data.week} today={today} />
            </section>
            <section className="card p-5">
              <h2 className="mb-4 text-base font-semibold">Today by status</h2>
              <StatusBar jobs={jobs} />
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
