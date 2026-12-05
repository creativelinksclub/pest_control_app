import { Link } from 'react-router-dom'
import { Calendar, ChevronRight, Clock, Info, MapPin, Play, User } from 'lucide-react'
import type { Assignment } from '../lib/types'
import { fmtDate, fmtTime, isOverdue, parseISO, todayISO } from '../lib/format'
import { JobIcon, PriorityBadge, StatusBadge, TimeChip } from './ui'

/** "in 45 min" / "in 2 h" / "20 min late" for a job that has not started yet. */
export function countdown(job: Pick<Assignment, 'assignment_date' | 'reporting_time' | 'status'>, now = new Date()): string | null {
  if (job.status !== 'assigned' && job.status !== 'on_the_way') return null
  const due = parseISO(job.assignment_date)
  const [h, m] = job.reporting_time.split(':').map(Number)
  due.setHours(h, m, 0, 0)
  const mins = Math.round((due.getTime() - now.getTime()) / 60000)
  const abs = Math.abs(mins)
  const txt = abs >= 120 ? `${Math.round(abs / 60)} h` : abs >= 60 ? `${Math.floor(abs / 60)} h ${abs % 60} min` : `${abs} min`
  if (mins >= 0) return mins <= 1 ? 'Due now' : `Starts in ${txt}`
  return `${txt} late`
}

/** What the main button on a job card does for this job. */
function mainAction(job: Assignment): { to: string; label: string; start: boolean } {
  const open = job.status === 'assigned' || job.status === 'on_the_way'
  if (open && job.assignment_date <= todayISO()) return { to: `/worker/jobs/${job.id}?start=1`, label: 'Start Job', start: true }
  if (job.status === 'in_progress') return { to: `/worker/jobs/${job.id}`, label: 'Continue Job', start: true }
  return { to: `/worker/jobs/${job.id}`, label: 'View Job Details', start: false }
}

/** Compact job summary card used across the worker portal. `featured` is the "up next" hero card. */
export function WorkerJobCard({
  job,
  showDate,
  onViewLocation,
  actions,
  featured,
}: {
  job: Assignment
  showDate?: boolean
  onViewLocation?: () => void
  actions?: boolean
  featured?: boolean
}) {
  const late = isOverdue(job)
  const left = countdown(job)
  const main = mainAction(job)
  if (featured) {
    return (
      <div className="hero p-5" data-testid="featured-job">
        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-light">Up next</span>
            {left && <span className={`rounded-full px-3 py-1 text-xs font-bold ${late ? 'bg-red-500/90 text-white' : 'bg-white/15 text-white'}`}>{left}</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold text-white">{job.task_type}</h3>
            <PriorityBadge priority={job.priority} />
          </div>
          {job.customer_name && <p className="mt-0.5 text-sm text-white/80">{job.customer_name}</p>}
          <div className="mt-3 space-y-2 text-[15px] text-white/90">
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
              <span className="leading-snug">{job.address}</span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/75">
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" /> Report at <b className="text-white">{fmtTime(job.reporting_time)}</b>
              </span>
              <StatusBadge status={job.status} />
            </div>
            {job.instructions && <p className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white/85">{job.instructions}</p>}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button className="btn min-h-[48px] whitespace-nowrap border border-white/30 bg-white/10 text-white hover:bg-white/20" onClick={onViewLocation}>
              <MapPin className="h-4 w-4" /> View Location
            </button>
            <Link to={main.to} className="btn min-h-[48px] bg-brand-light text-deep hover:bg-white">
              {main.start && <Play className="h-4 w-4" />} {main.label}
            </Link>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className={`card overflow-hidden p-0 ${late ? 'ring-2 ring-bad/40' : ''}`}>
      <div className="flex items-start gap-3 p-4">
        <JobIcon status={job.status} overdue={late} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-lg font-semibold leading-tight">{job.task_type}</h3>
            <PriorityBadge priority={job.priority} />
          </div>
          {job.customer_name && <p className="mt-0.5 text-sm font-medium text-muted">{job.customer_name}</p>}
        </div>
        <TimeChip time={fmtTime(job.reporting_time)} late={late} />
      </div>

      <div className="space-y-3 px-4 pb-4">
        <div className="flex items-start gap-2 rounded-2xl bg-black/[0.04] px-3 py-2.5 text-[15px]">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span className="leading-snug">{job.address}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge status={job.status} />
          {left && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${late ? 'bg-bad/10 text-bad' : 'bg-brand-soft text-brand-dark'}`}>{left}</span>}
          {showDate && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/5 px-2.5 py-1 text-xs font-medium text-ink">
              <Calendar className="h-3.5 w-3.5" /> {fmtDate(job.assignment_date)}
            </span>
          )}
          {job.supervisor && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/5 px-2.5 py-1 text-xs font-medium text-ink">
              <User className="h-3.5 w-3.5" /> {job.supervisor.full_name}
            </span>
          )}
        </div>
        {job.instructions && (
          <p className="flex items-start gap-2 rounded-2xl bg-warn/10 px-3 py-2.5 text-sm text-ink">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /> {job.instructions}
          </p>
        )}
      </div>

      {actions ? (
        <div className="grid grid-cols-2 gap-3 border-t border-line bg-black/[0.02] p-3">
          <button className="btn btn-secondary min-h-[48px] whitespace-nowrap" onClick={onViewLocation}>
            <MapPin className="h-4 w-4" /> View Location
          </button>
          <Link to={main.to} className="btn btn-primary min-h-[48px]">
            {main.start && <Play className="h-4 w-4" />} {main.label}
          </Link>
        </div>
      ) : (
        <Link to={`/worker/jobs/${job.id}`} className="flex items-center justify-between border-t border-line bg-black/[0.02] px-4 py-3 text-sm font-semibold text-brand-dark hover:bg-black/5">
          Open details <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  )
}
