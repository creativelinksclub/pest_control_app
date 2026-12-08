import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { listAssignments } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { fmtClock, fmtDate } from '../../lib/format'
import type { JobStatus } from '../../lib/types'
import { EmptyState, ErrorBox, JobIcon, PageHeader, Spinner, StatusBadge } from '../../components/ui'

type Tab = 'awaiting_review' | 'completed' | 'issue_reported'
const TABS: { id: Tab; label: string }[] = [
  { id: 'awaiting_review', label: 'Awaiting Review' },
  { id: 'completed', label: 'Approved' },
  { id: 'issue_reported', label: 'Issues' },
]

export default function CompletedJobs() {
  const [tab, setTab] = useState<Tab>('awaiting_review')
  const statuses: JobStatus[] = [tab]
  const { data, loading, error, reload } = useAsync(() => listAssignments({ statuses, newestFirst: true, limit: 200 }), [tab])
  useRefreshOnNotification(reload)

  return (
    <div>
      <PageHeader title="Completed Jobs" subtitle="Review the after-work photos and service report, then approve the work." />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${tab === t.id ? 'bg-navy text-white' : 'bg-white text-muted ring-1 ring-slate-200 hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && data.length === 0 && <EmptyState title="Nothing here" hint={tab === 'awaiting_review' ? 'No jobs are waiting for review.' : undefined} />}

      <div className="space-y-3">
        {(data ?? []).map((j) => (
          <Link key={j.id} to={`/supervisor/jobs/${j.id}`} className="card flex items-center gap-3 p-4 transition hover:shadow-pop">
            <JobIcon status={j.status} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {j.worker?.full_name} <span className="font-normal text-muted">· {j.task_type}</span>
              </p>
              <p className="mt-0.5 truncate text-sm text-muted">
                {fmtDate(j.assignment_date)} · {fmtClock(j.started_at)} → {fmtClock(j.completed_at)}
              </p>
              <p className="truncate text-xs text-muted">{j.address}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <StatusBadge status={j.status} />
              <ChevronRight className="h-4 w-4 text-muted" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
