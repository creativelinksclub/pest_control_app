import { listAssignments } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { addDays, fmtDate, todayISO } from '../../lib/format'
import type { Assignment } from '../../lib/types'
import { EmptyState, ErrorBox, PageHeader, Spinner } from '../../components/ui'
import { WorkerJobCard } from '../../components/JobCards'

export default function Upcoming() {
  const tomorrow = addDays(todayISO(), 1)
  const { data, loading, error, reload } = useAsync(() => listAssignments({ from: tomorrow, statuses: ['assigned', 'on_the_way'] }), [tomorrow])
  useRefreshOnNotification(reload)

  const groups: Record<string, Assignment[]> = {}
  for (const j of data ?? []) (groups[j.assignment_date] ??= []).push(j)

  return (
    <div>
      <PageHeader title="Upcoming Work" subtitle="Tap a job to see the full details and map." />
      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && data.length === 0 && <EmptyState title="No upcoming work" hint="New assignments will appear here." />}
      <div className="space-y-6">
        {Object.entries(groups).map(([date, jobs]) => (
          <section key={date}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            <div className="space-y-3">
              {jobs.map((j) => (
                <WorkerJobCard key={j.id} job={j} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
