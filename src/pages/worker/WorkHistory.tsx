import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { listAssignments } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { fmtClock, fmtDate, todayISO } from '../../lib/format'
import type { Assignment } from '../../lib/types'
import { EmptyState, ErrorBox, PageHeader, Spinner, StatusBadge } from '../../components/ui'

type Filter = 'all' | 'completed' | 'pending' | 'cancelled'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'completed', label: 'Completed' },
  { id: 'pending', label: 'Pending' },
  { id: 'cancelled', label: 'Cancelled' },
]

const matches = (j: Assignment, f: Filter) => {
  if (f === 'all') return true
  if (f === 'completed') return j.status === 'completed' || j.status === 'awaiting_review'
  if (f === 'cancelled') return j.status === 'cancelled'
  return ['assigned', 'on_the_way', 'in_progress', 'issue_reported'].includes(j.status)
}

export default function WorkHistory() {
  const [filter, setFilter] = useState<Filter>('all')
  const today = todayISO()
  const { data, loading, error, reload } = useAsync(async () => {
    const all = await listAssignments({ newestFirst: true, limit: 300 })
    // Future, not-yet-started jobs belong on the Upcoming page.
    return all.filter((j) => !(j.assignment_date > today && (j.status === 'assigned' || j.status === 'on_the_way')))
  }, [today])
  useRefreshOnNotification(reload)

  const rows = (data ?? []).filter((j) => matches(j, filter))

  return (
    <div>
      <PageHeader title="My Work History" />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
              filter === f.id ? 'bg-navy text-white' : 'bg-white text-muted ring-1 ring-slate-200 hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && rows.length === 0 && <EmptyState title="No jobs found" hint="Try a different filter." />}

      <div className="space-y-3">
        {rows.map((j) => (
          <Link key={j.id} to={`/worker/jobs/${j.id}`} className="card block p-4 transition hover:border-navy/30">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{fmtDate(j.assignment_date)}</p>
                <p className="mt-0.5 text-base font-semibold">{j.task_type}</p>
                <p className="mt-0.5 text-sm text-muted">{j.address}</p>
              </div>
              <StatusBadge status={j.status} />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span>Supervisor: {j.supervisor?.full_name ?? '—'}</span>
              <span>
                {fmtClock(j.started_at)} → {fmtClock(j.completed_at)}
              </span>
              <ChevronRight className="h-4 w-4" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
