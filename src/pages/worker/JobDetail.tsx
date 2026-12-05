import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Camera, CheckCircle2, ClipboardCheck, ExternalLink, Loader2, MapPin, Navigation, Phone, Play, Repeat } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { getAssignment, getServiceReport, listPhotos, rpc } from '../../lib/api'
import { errMsg, useAsync } from '../../lib/hooks'
import { useRefreshOnNotification } from '../../lib/notifications'
import { fmtDate, fmtDateTime, fmtTime, isOverdue, mapsDirectionsUrl, OUTCOME_LABEL, telUrl } from '../../lib/format'
import type { Assignment, Outcome } from '../../lib/types'
import { ErrorBox, Notice, PriorityBadge, Spinner, StatusBadge, useToast } from '../../components/ui'
import { MapView } from '../../components/Maps'
import { PhotoCapture, PhotoGallery } from '../../components/Photos'
import { ServiceReportForm, ServiceReportView } from '../../components/ServiceReport'
import { JobSteps } from '../../components/JobSteps'

const OUTCOMES: Outcome[] = ['completed', 'unable_to_complete', 'customer_unavailable', 'other_issue']

function getGps(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 60000 },
    )
  })
}

export default function WorkerJobDetail() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const toast = useToast()
  const [showMap, setShowMap] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>('completed')
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState('')

  const { data, loading, error: loadError, reload } = useAsync(async () => {
    const [a, photos, report] = await Promise.all([getAssignment(id), listPhotos(id), getServiceReport(id)])
    return { a, photos, report }
  }, [id])
  useRefreshOnNotification(reload, id)

  // Arriving from a card's "Start Job" button: go straight to the before-photos step and START JOB button.
  const [params] = useSearchParams()
  const startRef = useRef<HTMLElement | null>(null)
  const wantsStart = params.get('start') === '1'
  const loadedId = data?.a.id
  useEffect(() => {
    if (wantsStart && loadedId) startRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [wantsStart, loadedId])

  if (loading && !data) return <Spinner />
  if (loadError || !data || !profile) {
    return (
      <div className="space-y-4">
        <Link to="/worker" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <ErrorBox>{loadError ?? 'Could not load this job.'}</ErrorBox>
      </div>
    )
  }

  const a: Assignment = data.a
  const before = data.photos.filter((p) => p.category === 'BEFORE')
  const after = data.photos.filter((p) => p.category === 'AFTER')
  const notStarted = a.status === 'assigned' || a.status === 'on_the_way'
  const inProgress = a.status === 'in_progress'

  const run = async (fn: () => Promise<void>, okMsg?: string) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      if (okMsg) toast(okMsg)
      reload()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const startJob = () =>
    run(async () => {
      const gps = await getGps() // optional
      await rpc('worker_start_job', { p_id: a.id, p_lat: gps?.lat ?? null, p_lng: gps?.lng ?? null })
    }, 'Before-work photos submitted. Your job has started.')

  const submitOutcome = () =>
    run(async () => {
      const gps = outcome === 'completed' ? await getGps() : null
      await rpc('worker_complete_job', { p_id: a.id, p_outcome: outcome, p_remarks: remarks, p_lat: gps?.lat ?? null, p_lng: gps?.lng ?? null })
      setRemarks('')
      setReporting(false)
    }, outcome === 'completed' ? 'Work completion submitted successfully.' : 'Your report has been sent to your supervisor.')

  const hasReport = !!data.report
  const canComplete = outcome !== 'completed' || (after.length > 0 && hasReport)
  const needRemarks = outcome !== 'completed' && !remarks.trim()

  const completionForm = (allowCompleted: boolean) => {
    const options = allowCompleted ? OUTCOMES : OUTCOMES.filter((o) => o !== 'completed')
    return (
      <div className="space-y-4">
        <div>
          <p className="label">Work Status</p>
          <div className="grid grid-cols-2 gap-2">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOutcome(o)}
                className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                  outcome === o ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-ink hover:bg-slate-50'
                }`}
              >
                {OUTCOME_LABEL[o]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="work-remarks" className="label">Work Remarks {outcome === 'completed' ? '(optional)' : '(required – explain what happened)'}</label>
          <textarea id="work-remarks" className="input min-h-[90px]" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Anything your supervisor should know" />
        </div>
        {outcome === 'completed' && after.length === 0 && (
          <Notice tone="warn">After-work photos are required. Take and submit at least one photo above before completing the job.</Notice>
        )}
        {outcome === 'completed' && after.length > 0 && !hasReport && (
          <Notice tone="warn">Save the service report above (areas treated and chemicals used) before completing the job.</Notice>
        )}
        <button className="btn btn-success btn-lg" disabled={busy || !canComplete || needRemarks || (outcome === 'completed' && !allowCompleted)} onClick={() => void submitOutcome()}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
          {outcome === 'completed' ? 'COMPLETE JOB' : 'SUBMIT REPORT'}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <Link to="/worker" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>

      {/* Job details */}
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{a.task_type}</h1>
            <PriorityBadge priority={a.priority} />
            {a.series_no && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                <Repeat className="h-3 w-3" /> Visit {a.series_no} of {a.series_total}
              </span>
            )}
          </div>
          <StatusBadge status={a.status} />
        </div>
        {a.customer_name && <p className="mt-1 font-medium">{a.customer_name}</p>}
        {a.customer_phone && (
          <a href={telUrl(a.customer_phone)} className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
            <Phone className="h-4 w-4" /> {a.customer_phone}
          </a>
        )}
        <p className="mt-3 text-[17px] font-medium leading-snug">{a.address}</p>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Date</dt>
            <dd className="font-semibold">{fmtDate(a.assignment_date)}</dd>
          </div>
          <div>
            <dt className="text-muted">Reporting time</dt>
            <dd className="font-semibold">{fmtTime(a.reporting_time)}</dd>
          </div>
          <div>
            <dt className="text-muted">Supervisor</dt>
            <dd className="font-semibold">{a.supervisor?.full_name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">Started / Completed</dt>
            <dd className="font-semibold">
              {fmtDateTime(a.started_at)} / {fmtDateTime(a.completed_at)}
            </dd>
          </div>
        </dl>
        {a.instructions && (
          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
            <p className="font-semibold">Instructions</p>
            <p className="mt-1 text-muted">{a.instructions}</p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="btn btn-secondary min-h-[48px]" onClick={() => setShowMap(!showMap)}>
            <MapPin className="h-4 w-4" /> {showMap ? 'Hide Map' : 'View Location'}
          </button>
          <a className="btn btn-primary min-h-[48px]" href={mapsDirectionsUrl(a.latitude, a.longitude)} target="_blank" rel="noreferrer">
            <Navigation className="h-4 w-4" /> Directions
          </a>
        </div>
        {showMap && (
          <div className="mt-4">
            <MapView lat={a.latitude} lng={a.longitude} />
            <a className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand" href={mapsDirectionsUrl(a.latitude, a.longitude)} target="_blank" rel="noreferrer">
              Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>

      {!['cancelled', 'issue_reported'].includes(a.status) && (
        <JobSteps before={before.length > 0} started={!!a.started_at} after={after.length > 0} report={!!data.report} finished={a.status === 'awaiting_review' || a.status === 'completed'} />
      )}

      {error && <ErrorBox>{error}</ErrorBox>}

      {isOverdue(a) && <Notice tone="bad">This job is past its reporting time. Start it or report a problem so your supervisor knows.</Notice>}

      {/* Status notices */}
      {a.status === 'cancelled' && <Notice tone="bad">This job was cancelled{a.cancel_reason ? `: ${a.cancel_reason}` : '.'}</Notice>}
      {a.more_photos_requested && inProgress && (
        <Notice tone="warn">
          Your supervisor asked for more photos{a.supervisor_remarks ? `: “${a.supervisor_remarks}”` : '.'} Add them below, then complete the job again.
        </Notice>
      )}
      {a.status === 'awaiting_review' && <Notice tone="info">Your completion was submitted and is waiting for supervisor review.</Notice>}
      {a.status === 'completed' && <Notice tone="ok">Approved by your supervisor.{a.supervisor_remarks ? ` “${a.supervisor_remarks}”` : ''}</Notice>}
      {a.status === 'issue_reported' && (
        <Notice tone="bad">
          You reported: {a.outcome ? OUTCOME_LABEL[a.outcome] : 'an issue'}. {a.worker_remarks}
          {a.supervisor_remarks ? ` Supervisor: “${a.supervisor_remarks}”` : ''}
        </Notice>
      )}

      {/* BEFORE WORK */}
      {(notStarted || before.length > 0) && (
        <section ref={startRef} className="card scroll-mt-20 space-y-4 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Camera className="h-5 w-5 text-brand" /> Before Work Photos
            </h2>
            {notStarted && <p className="mt-1 text-sm text-muted">Take photos of the site before starting the pest-control treatment.</p>}
          </div>
          <PhotoGallery photos={before} category="BEFORE" emptyText="No before-work photos submitted yet." />
          {notStarted && <PhotoCapture assignmentId={a.id} workerId={profile.id} category="BEFORE" onSubmitted={reload} />}
        </section>
      )}

      {/* START JOB */}
      {notStarted && (
        <section className="space-y-3">
          {a.status === 'assigned' && (
            <button className="btn btn-secondary btn-lg !text-base" disabled={busy} onClick={() => void run(() => rpc('worker_on_the_way', { p_id: a.id }), 'Status updated: On the Way')}>
              <Navigation className="h-5 w-5" /> I'm On the Way
            </button>
          )}
          {before.length === 0 && <Notice tone="warn">Step 1: submit at least one before-work photo above. Step 2: press START JOB.</Notice>}
          <button className="btn btn-primary btn-lg" disabled={busy || before.length === 0} onClick={() => void startJob()}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />} {busy ? 'STARTING… (getting your location)' : 'START JOB'}
          </button>

          <button className="w-full text-center text-sm font-semibold text-bad underline-offset-2 hover:underline" onClick={() => { setReporting(!reporting); setOutcome('unable_to_complete') }}>
            {reporting ? 'Cancel report' : "Can't do this job? Report a problem"}
          </button>
          {reporting && <div className="card p-5">{completionForm(false)}</div>}
        </section>
      )}

      {/* AFTER WORK + completion */}
      {inProgress && (
        <section className="card space-y-4 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Camera className="h-5 w-5 text-brand" /> After Work Photos
            </h2>
            <p className="mt-1 text-sm text-muted">Take photos of the completed work before leaving the site.</p>
          </div>
          <PhotoGallery photos={after} category="AFTER" emptyText="No after-work photos submitted yet." />
          <PhotoCapture assignmentId={a.id} workerId={profile.id} category="AFTER" onSubmitted={reload} />
          <hr className="border-slate-100" />
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <ClipboardCheck className="h-5 w-5 text-brand" /> Service Report
            </h2>
            <p className="mt-1 text-sm text-muted">Record what was treated and used. The customer can sign on your phone.</p>
          </div>
          <ServiceReportForm assignment={a} onSaved={reload} />
          <hr className="border-slate-100" />
          <h3 className="text-base font-semibold">Work Completion</h3>
          {completionForm(true)}
        </section>
      )}

      {/* Read-only evidence once the job is finished */}
      {!notStarted && !inProgress && (
        <>
          {a.worker_remarks && a.status !== 'issue_reported' && (
            <div className="card p-5 text-sm">
              <p className="font-semibold">Your remarks</p>
              <p className="mt-1 text-muted">{a.worker_remarks}</p>
            </div>
          )}
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-semibold">After Work Photos</h2>
            <PhotoGallery photos={after} category="AFTER" emptyText="No after-work photos were submitted." />
          </section>
          {a.outcome === 'completed' && (
            <section className="card space-y-3 p-5">
              <h2 className="text-lg font-semibold">Service Report</h2>
              <ServiceReportView assignment={a} workerName={profile.full_name} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
