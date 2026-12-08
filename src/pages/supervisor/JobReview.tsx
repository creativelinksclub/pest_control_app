import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Camera, CheckCircle2, Flag, Loader2, MapPin, MessageSquare, Pencil, Phone, Repeat, RotateCcw, XCircle } from 'lucide-react'
import { getAssignment, listPhotos, listUpdates, rpc } from '../../lib/api'
import { errMsg, useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { distanceKm, fmtDate, fmtDateTime, fmtDuration, fmtTime, isOverdue, mapsDirectionsUrl, OUTCOME_LABEL, telUrl } from '../../lib/format'
import { ErrorBox, Modal, Notice, PriorityBadge, Spinner, StatusBadge, useToast } from '../../components/ui'
import { MapView } from '../../components/Maps'
import { PhotoGallery } from '../../components/Photos'
import { ServiceReportView } from '../../components/ServiceReport'

const EVENT_LABEL: Record<string, string> = {
  created: 'Assignment created',
  edited: 'Assignment edited',
  cancelled: 'Assignment cancelled',
  on_the_way: 'Worker on the way',
  photos_before: 'Before-work photos submitted',
  photos_after: 'After-work photos submitted',
  started: 'Job started',
  completion_submitted: 'Completion submitted',
  issue_reported: 'Issue reported',
  approved: 'Completion approved',
  more_photos_requested: 'More photos requested',
  flagged: 'Flagged for admin review',
  remark: 'Supervisor remark',
  reopened: 'Job re-opened',
  service_report: 'Service report saved',
}

type Action = 'approve' | 'request_photos' | 'flag' | 'remark' | 'reopen'

export default function JobReview() {
  const { id = '' } = useParams()
  const toast = useToast()
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [confirm, setConfirm] = useState<Action | null>(null)
  const [error, setError] = useState('')

  const { data, loading, error: loadError, reload } = useAsync(async () => {
    const [a, photos, updates] = await Promise.all([getAssignment(id), listPhotos(id), listUpdates(id)])
    return { a, photos, updates }
  }, [id])
  useRefreshOnNotification(reload, id)

  if (loading && !data) return <Spinner />
  if (loadError || !data) return <ErrorBox>{loadError ?? 'Could not load this job.'}</ErrorBox>

  const { a, photos, updates } = data
  const before = photos.filter((p) => p.category === 'BEFORE')
  const after = photos.filter((p) => p.category === 'AFTER')
  const hasPin = a.latitude != null && a.longitude != null

  const review = a.status === 'awaiting_review'
  const canFlag = a.status !== 'cancelled'
  const canReopen = a.status === 'issue_reported'
  const editable = a.status === 'assigned' || a.status === 'on_the_way'

  const doAction = async (action: Action) => {
    setBusy(true)
    setError('')
    try {
      await rpc('supervisor_review_job', { p_id: a.id, p_action: action, p_remarks: remarks })
      toast(
        {
          approve: 'Job approved.',
          request_photos: 'Additional photos requested from the worker.',
          flag: 'Flagged for administrator review.',
          remark: 'Remark saved.',
          reopen: 'Job re-opened for the worker.',
        }[action],
      )
      setRemarks('')
      setConfirm(null)
      reload()
    } catch (e) {
      setError(errMsg(e))
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <Link to="/supervisor/completed" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>

      {/* Summary */}
      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{a.task_type}</h1>
              <PriorityBadge priority={a.priority} />
              {a.series_no && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  <Repeat className="h-3 w-3" /> Visit {a.series_no} of {a.series_total}
                </span>
              )}
              {isOverdue(a) && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-bad ring-1 ring-inset ring-red-200">Overdue</span>}
            </div>
            {a.customer_name && <p className="mt-1 text-muted">{a.customer_name}</p>}
            {a.customer_phone && (
              <a href={telUrl(a.customer_phone)} className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                <Phone className="h-4 w-4" /> {a.customer_phone}
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            {a.flagged_for_admin && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-bad ring-1 ring-inset ring-red-200">Flagged for admin</span>}
            <StatusBadge status={a.status} />
          </div>
        </div>

        <dl className="mt-5 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Worker" value={a.worker ? `${a.worker.full_name} (${a.worker.employee_id})` : '—'} />
          <Info label="Assigned date" value={fmtDate(a.assignment_date)} />
          <Info label="Reporting time" value={fmtTime(a.reporting_time)} />
          <Info label="Worker's report" value={a.outcome ? OUTCOME_LABEL[a.outcome] : '—'} />
          <Info label="Start time" value={fmtDateTime(a.started_at)} />
          <Info label="Completion time" value={fmtDateTime(a.completed_at)} />
          <Info label="Time on site" value={fmtDuration(a.started_at, a.completed_at)} />
          <Info
            label="Start location check"
            value={
              a.start_latitude == null || a.start_longitude == null
                ? a.started_at ? 'No GPS captured' : '—'
                : a.latitude == null || a.longitude == null
                ? 'GPS captured (no location pinned for this job)'
                : `${distanceKm(a.start_latitude, a.start_longitude, a.latitude, a.longitude).toFixed(2)} km from the job site`
            }
          />
          <div className="sm:col-span-2">
            <Info label="Job location" value={a.address} />
          </div>
        </dl>

        {a.instructions && <Info className="mt-4" label="Instructions" value={a.instructions} />}
        {a.worker_remarks && (
          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <p className="font-semibold">Worker remarks</p>
            <p className="mt-1 text-muted">{a.worker_remarks}</p>
          </div>
        )}
        {a.cancelled_at && <div className="mt-4"><Notice tone="bad">Cancelled {fmtDateTime(a.cancelled_at)}{a.cancel_reason ? `: ${a.cancel_reason}` : ''}</Notice></div>}

        <div className="mt-5 flex flex-wrap gap-2">
          {hasPin && (
            <button className="btn btn-secondary" onClick={() => setShowMap(!showMap)}>
              <MapPin className="h-4 w-4" /> {showMap ? 'Hide map' : 'Show map'}
            </button>
          )}
          <a className="btn btn-secondary" href={mapsDirectionsUrl(a.latitude, a.longitude, a.address)} target="_blank" rel="noreferrer">
            Open in Google Maps
          </a>
          {editable && (
            <Link className="btn btn-secondary" to={`/supervisor/assign?edit=${a.id}`}>
              <Pencil className="h-4 w-4" /> Edit assignment
            </Link>
          )}
        </div>
        {showMap && hasPin && <div className="mt-4"><MapView lat={a.latitude!} lng={a.longitude!} /></div>}
      </div>

      {/* Photos. Before-work photos are no longer taken; older jobs may still have some, so they are shown when present. */}
      {(before.length > 0 || after.length > 0 || !a.outcome || a.outcome === 'completed') && (
        <div className={`grid gap-5 ${before.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          {before.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                <Camera className="h-5 w-5 text-brand" /> Before Work <span className="text-sm font-normal text-muted">({before.length})</span>
              </h2>
              <PhotoGallery photos={before} category="BEFORE" emptyText="" />
            </section>
          )}
          <section className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Camera className="h-5 w-5 text-ok" /> After Work <span className="text-sm font-normal text-muted">({after.length})</span>
            </h2>
            <PhotoGallery photos={after} category="AFTER" emptyText="No after-work photos submitted yet." />
          </section>
        </div>
      )}

      {(a.outcome === 'completed' || a.status === 'in_progress') && (
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-semibold">Service Report</h2>
          <ServiceReportView assignment={a} />
        </section>
      )}

      {/* Review actions */}
      {a.status !== 'cancelled' && (
        <section className="card space-y-4 p-5">
          <h2 className="text-lg font-semibold">Review</h2>
          {error && <ErrorBox>{error}</ErrorBox>}
          {a.supervisor_remarks && <p className="text-sm text-muted">Latest remark: “{a.supervisor_remarks}”</p>}
          <div>
            <label htmlFor="review-remarks" className="label">Remarks {review ? '(required to request photos or flag)' : ''}</label>
            <textarea id="review-remarks" className="input min-h-[90px]" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Add a remark for the worker or the record" />
          </div>
          <div className="flex flex-wrap gap-2">
            {review && (
              <button className="btn btn-success" disabled={busy} onClick={() => setConfirm('approve')}>
                <CheckCircle2 className="h-4 w-4" /> Approve completion
              </button>
            )}
            {review && (
              <button className="btn btn-secondary" disabled={busy || !remarks.trim()} onClick={() => void doAction('request_photos')}>
                <Camera className="h-4 w-4" /> Request additional photos
              </button>
            )}
            {canReopen && (
              <button className="btn btn-secondary" disabled={busy} onClick={() => void doAction('reopen')}>
                <RotateCcw className="h-4 w-4" /> Re-open for worker
              </button>
            )}
            <button className="btn btn-secondary" disabled={busy || !remarks.trim()} onClick={() => void doAction('remark')}>
              <MessageSquare className="h-4 w-4" /> Save remark
            </button>
            {canFlag && !a.flagged_for_admin && (
              <button className="btn btn-secondary !text-bad" disabled={busy || !remarks.trim()} onClick={() => void doAction('flag')}>
                <Flag className="h-4 w-4" /> Flag for admin review
              </button>
            )}
          </div>
          {!review && a.status === 'in_progress' && <p className="text-xs text-muted">Approval is available once the worker submits the completion.</p>}
        </section>
      )}

      {/* Audit trail */}
      <section className="card p-5">
        <h2 className="mb-4 text-lg font-semibold">Job history</h2>
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
          {updates.map((u) => (
            <li key={u.id} className="relative">
              <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-navy ring-4 ring-white" />
              <p className="text-sm font-semibold">{EVENT_LABEL[u.event_type] ?? u.event_type}</p>
              {u.message && u.message !== EVENT_LABEL[u.event_type] && <p className="text-sm text-muted">{u.message}</p>}
              <p className="text-xs text-muted">
                {fmtDateTime(u.created_at)} · {u.actor?.full_name ?? 'Administrator'}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {confirm === 'approve' && (
        <Modal title="Approve this job?" onClose={() => setConfirm(null)}>
          <p className="text-sm text-muted">The worker is notified and the job is marked Completed. You have reviewed {after.length} after-work photo(s).</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => setConfirm(null)}>
              <XCircle className="h-4 w-4" /> Not yet
            </button>
            <button className="btn btn-success" disabled={busy} onClick={() => void doAction('approve')}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Approve
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Info({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold">{value}</dd>
    </div>
  )
}
