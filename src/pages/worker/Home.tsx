import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, ExternalLink } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { listAssignments } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { addDays, fmtDate, fmtTime, greeting, mapsDirectionsUrl, todayISO } from '../../lib/format'
import type { Assignment } from '../../lib/types'
import { EmptyState, ErrorBox, Modal, Spinner, StatusBadge } from '../../components/ui'
import { WorkerJobCard } from '../../components/JobCards'
import { AttendanceCard } from '../../components/Attendance'
import { MapView } from '../../components/Maps'

export default function WorkerHome() {
  const { profile } = useAuth()
  const today = todayISO()
  const [mapJob, setMapJob] = useState<Assignment | null>(null)

  const { data, loading, error, reload } = useAsync(async () => {
    const [todayJobs, upcoming, done] = await Promise.all([
      listAssignments({ from: today, to: today }),
      listAssignments({ from: addDays(today, 1), statuses: ['assigned', 'on_the_way'], limit: 3 }),
      listAssignments({ statuses: ['completed', 'awaiting_review'], newestFirst: true, limit: 3 }),
    ])
    return { todayJobs: todayJobs.filter((j) => j.status !== 'cancelled'), upcoming, done }
  }, [today])
  useRefreshOnNotification(reload)

  const firstName = profile?.full_name.split(' ')[0] ?? ''
  const doneToday = (data?.todayJobs ?? []).filter((j) => j.status === 'completed' || j.status === 'awaiting_review').length
  const nextId = (data?.todayJobs ?? []).filter((j) => ['assigned', 'on_the_way', 'in_progress'].includes(j.status)).sort((a, b) => a.reporting_time.localeCompare(b.reporting_time))[0]?.id

  return (
    <div className="space-y-8">
      <div className="hero p-5">
        <div className="relative z-10">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-white/75">{fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {data && (
            <div className="mt-4" data-testid="day-progress">
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/85">
                  {data.todayJobs.length === 0 ? 'No jobs today' : `${doneToday} of ${data.todayJobs.length} job${data.todayJobs.length > 1 ? 's' : ''} done today`}
                </span>
                {data.todayJobs.length > 0 && <span className="num font-semibold">{Math.round((doneToday / data.todayJobs.length) * 100)}%</span>}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-brand-light transition-all duration-700" style={{ width: data.todayJobs.length ? `${(doneToday / data.todayJobs.length) * 100}%` : '0%' }} />
              </div>
            </div>
          )}
        </div>
      </div>

      <AttendanceCard />

      {loading && !data && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}

      {data && (
        <>
          <section>
            <h2 className="mb-3 text-lg font-semibold">Today's Work</h2>
            {data.todayJobs.length === 0 ? (
              <EmptyState title="You have no work assigned for today." />
            ) : (
              <div className="space-y-4">
                {data.todayJobs.map((j) => (
                  <WorkerJobCard key={j.id} job={j} actions featured={j.id === nextId} onViewLocation={() => setMapJob(j)} />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Coming Up</h2>
              <Link to="/worker/upcoming" className="flex items-center text-sm font-semibold text-brand">
                See all <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            {data.upcoming.length === 0 ? (
              <p className="text-sm text-muted">No upcoming work scheduled.</p>
            ) : (
              <div className="card divide-y divide-slate-100">
                {data.upcoming.map((j) => (
                  <Link key={j.id} to={`/worker/jobs/${j.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{j.task_type}</p>
                      <p className="truncate text-sm text-muted">
                        {fmtDate(j.assignment_date, { weekday: 'short', day: 'numeric', month: 'short' })} · {fmtTime(j.reporting_time)} · {j.address}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Recently Completed</h2>
              <Link to="/worker/history" className="flex items-center text-sm font-semibold text-brand">
                My Work History <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            {data.done.length === 0 ? (
              <p className="text-sm text-muted">No completed work yet.</p>
            ) : (
              <div className="card divide-y divide-slate-100">
                {data.done.map((j) => (
                  <Link key={j.id} to={`/worker/jobs/${j.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{j.task_type}</p>
                      <p className="truncate text-sm text-muted">
                        {fmtDate(j.assignment_date)} · {j.address}
                      </p>
                    </div>
                    <StatusBadge status={j.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {mapJob && (
        <Modal title="Work Location" onClose={() => setMapJob(null)}>
          <p className="mb-3 text-sm leading-snug">{mapJob.address}</p>
          {mapJob.latitude != null && mapJob.longitude != null && <MapView lat={mapJob.latitude} lng={mapJob.longitude} height={300} />}
          <a className="btn btn-primary btn-lg mt-4" href={mapsDirectionsUrl(mapJob.latitude, mapJob.longitude, mapJob.address)} target="_blank" rel="noreferrer">
            <ExternalLink className="h-5 w-5" /> Open directions in Google Maps
          </a>
        </Modal>
      )}
    </div>
  )
}
