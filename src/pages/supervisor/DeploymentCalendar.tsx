import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listAssignments } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { addDays, fmtDate, fmtTime, fmtWeekday, todayISO, weekStart } from '../../lib/format'
import type { Assignment, JobStatus } from '../../lib/types'
import { ErrorBox, PageHeader, PriorityBadge, Spinner, StatusBadge } from '../../components/ui'

const BORDER: Record<JobStatus, string> = {
  assigned: 'border-l-slate-400',
  on_the_way: 'border-l-sky-500',
  in_progress: 'border-l-warn',
  awaiting_review: 'border-l-violet-500',
  completed: 'border-l-ok',
  issue_reported: 'border-l-bad',
  cancelled: 'border-l-slate-300',
}

function Item({ j, compact }: { j: Assignment; compact?: boolean }) {
  const nav = useNavigate()
  return (
    <button
      onClick={() => nav(`/supervisor/jobs/${j.id}`)}
      className={`w-full rounded-xl border border-l-4 border-slate-200 bg-white p-3 text-left shadow-sm transition hover:shadow-md ${BORDER[j.status]} ${j.status === 'cancelled' ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{fmtTime(j.reporting_time)}</span>
        {!compact && <StatusBadge status={j.status} />}
      </div>
      <p className="mt-1 text-sm font-medium">{j.worker?.full_name}</p>
      <p className="text-sm text-muted">{j.task_type}</p>
      <p className="mt-0.5 line-clamp-2 text-xs text-muted">{j.address}</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {compact && <StatusBadge status={j.status} />}
        <PriorityBadge priority={j.priority} />
      </div>
    </button>
  )
}

export default function DeploymentCalendar() {
  const [view, setView] = useState<'day' | 'week'>('day')
  const [anchor, setAnchor] = useState(todayISO())

  const from = view === 'day' ? anchor : weekStart(anchor)
  const to = view === 'day' ? anchor : addDays(from, 6)
  const step = view === 'day' ? 1 : 7

  const { data, loading, error } = useAsync(() => listAssignments({ from, to }), [from, to])
  const days = view === 'day' ? [anchor] : Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const today = todayISO()

  return (
    <div>
      <PageHeader title="Deployment Calendar" subtitle="Today's, upcoming and previous assignments." />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-slate-200">
          {(['day', 'week'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${view === v ? 'bg-navy text-white' : 'text-muted hover:text-ink'}`}>
              {v === 'day' ? 'Daily' : 'Weekly'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-secondary px-3" onClick={() => setAnchor(addDays(anchor, -step))} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button className="btn btn-secondary" onClick={() => setAnchor(today)}>
            Today
          </button>
          <button className="btn btn-secondary px-3" onClick={() => setAnchor(addDays(anchor, step))} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-sm font-semibold">
            {view === 'day' ? fmtDate(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short', year: 'numeric' })}`}
          </span>
        </div>
      </div>

      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}

      {data && (
        <div className={view === 'week' ? 'grid gap-3 md:grid-cols-2 lg:grid-cols-7' : 'max-w-2xl'}>
          {days.map((d) => {
            const items = data.filter((j) => j.assignment_date === d)
            return (
              <div key={d} className={`rounded-2xl p-3 ${d === today ? 'bg-sky-50/70 ring-1 ring-sky-200' : 'bg-slate-100/60'}`}>
                {view === 'week' && <p className="mb-2 text-sm font-semibold">{fmtWeekday(d)}</p>}
                <div className="space-y-2">
                  {items.length === 0 ? <p className="py-3 text-center text-xs text-muted">No assignments</p> : items.map((j) => <Item key={j.id} j={j} compact={view === 'week'} />)}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
