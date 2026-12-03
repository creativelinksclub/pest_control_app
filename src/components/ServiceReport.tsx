import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Check, FileText, Loader2, Plus, Printer, Trash2 } from 'lucide-react'
import { getServiceReport, saveServiceReport, signedUrls } from '../lib/api'
import { newSignaturePath, uploadPhoto } from '../lib/photos'
import { CHEMICAL_UNITS, fmtDate, fmtDateTime, fmtDuration, fmtTime } from '../lib/format'
import { errMsg, useAsync } from '../lib/hooks'
import type { Assignment, Chemical, ServiceReport } from '../lib/types'
import { ErrorBox, Field, Notice, useToast } from './ui'

/* ------------------------------------------------------------------ */
/* Signature pad (finger / mouse drawing on a canvas)                  */
/* ------------------------------------------------------------------ */
export interface SignaturePadHandle {
  isEmpty: () => boolean
  clear: () => void
  toBlob: () => Promise<Blob | null>
}

export const SignaturePad = forwardRef<SignaturePadHandle, { onInk?: () => void }>(function SignaturePad({ onInk }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const inked = useRef(false)

  const ctx = () => {
    const c = canvas.current
    const g = c?.getContext('2d')
    if (g) {
      g.lineWidth = 2.5
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.strokeStyle = '#172B4D'
    }
    return g
  }
  const point = (e: ReactPointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * canvas.current!.width, y: ((e.clientY - r.top) / r.height) * canvas.current!.height }
  }

  useImperativeHandle(ref, () => ({
    isEmpty: () => !inked.current,
    clear: () => {
      const c = canvas.current
      if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
      inked.current = false
    },
    toBlob: () => new Promise((res) => (canvas.current ? canvas.current.toBlob(res, 'image/png') : res(null))),
  }))

  return (
    <div>
      <canvas
        ref={canvas}
        width={800}
        height={260}
        data-testid="signature-pad"
        aria-label="Customer signature area"
        className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drawing.current = true
          const g = ctx()
          const p = point(e)
          g?.beginPath()
          g?.moveTo(p.x, p.y)
          g?.lineTo(p.x + 0.1, p.y + 0.1)
          g?.stroke()
          inked.current = true
          onInk?.()
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return
          const g = ctx()
          const p = point(e)
          g?.lineTo(p.x, p.y)
          g?.stroke()
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      />
    </div>
  )
})

/* ------------------------------------------------------------------ */
/* Worker: fill in / update the report while the job is in progress    */
/* ------------------------------------------------------------------ */
interface ChemRow {
  name: string
  quantity: string
  unit: string
}

export function ServiceReportForm({ assignment, onSaved }: { assignment: Assignment; onSaved: () => void }) {
  const toast = useToast()
  const pad = useRef<SignaturePadHandle>(null)
  const { data: existing, loading, reload: reloadReport } = useAsync(() => getServiceReport(assignment.id), [assignment.id])
  const [ready, setReady] = useState(false)
  const [areas, setAreas] = useState('')
  const [chems, setChems] = useState<ChemRow[]>([])
  const [findings, setFindings] = useState('')
  const [recs, setRecs] = useState('')
  const [signer, setSigner] = useState('')
  const [hasInk, setHasInk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loading || ready) return
    if (existing) {
      setAreas(existing.areas_treated)
      setChems(existing.chemicals.map((c) => ({ name: c.name, quantity: String(c.quantity), unit: c.unit })))
      setFindings(existing.findings ?? '')
      setRecs(existing.recommendations ?? '')
      setSigner(existing.signer_name ?? assignment.customer_name ?? '')
    } else {
      setSigner(assignment.customer_name ?? '')
    }
    setReady(true)
  }, [loading, existing, ready, assignment.customer_name])

  const setChem = (i: number, patch: Partial<ChemRow>) => setChems((l) => l.map((c, k) => (k === i ? { ...c, ...patch } : c)))

  const save = async () => {
    setError('')
    if (!areas.trim()) return setError('Enter the areas treated.')
    const parsed: Chemical[] = []
    for (const c of chems) {
      const q = Number(c.quantity)
      if (!c.name.trim()) return setError('Every chemical needs a name. Remove empty rows.')
      if (!(q > 0)) return setError(`Enter a quantity greater than zero for ${c.name.trim()}.`)
      parsed.push({ name: c.name.trim(), quantity: q, unit: c.unit })
    }
    setBusy(true)
    try {
      let signaturePath: string | null = null
      if (pad.current && !pad.current.isEmpty()) {
        const blob = await pad.current.toBlob()
        if (blob) {
          signaturePath = newSignaturePath(assignment.id)
          await uploadPhoto(signaturePath, blob, () => undefined)
        }
      }
      await saveServiceReport(assignment.id, { chemicals: parsed, areas, findings, recommendations: recs, signer, signaturePath })
      toast('Service report saved.')
      pad.current?.clear()
      setHasInk(false)
      reloadReport()
      onSaved()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (!ready) return <p className="py-4 text-sm text-muted">Loading report…</p>

  return (
    <div className="space-y-4" data-testid="service-report-form">
      {error && <ErrorBox>{error}</ErrorBox>}
      <Field label="Areas treated">
        <textarea className="input min-h-[72px]" value={areas} onChange={(e) => setAreas(e.target.value)} placeholder="Kitchen, store room, drains…" />
      </Field>

      <div>
        <p className="label">Chemicals used</p>
        {chems.length === 0 && <p className="mb-2 text-sm text-muted">None added. Leave empty for an inspection with no treatment.</p>}
        <div className="space-y-2">
          {chems.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_84px_76px_40px] items-center gap-2">
              <input className="input !py-2" aria-label={`Chemical ${i + 1} name`} placeholder="Name" value={c.name} onChange={(e) => setChem(i, { name: e.target.value })} />
              <input className="input !py-2" aria-label={`Chemical ${i + 1} quantity`} inputMode="decimal" placeholder="Qty" value={c.quantity} onChange={(e) => setChem(i, { quantity: e.target.value })} />
              <select className="input !px-2 !py-2" aria-label={`Chemical ${i + 1} unit`} value={c.unit} onChange={(e) => setChem(i, { unit: e.target.value })}>
                {CHEMICAL_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
              <button type="button" className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-bad" aria-label={`Remove chemical ${i + 1}`} onClick={() => setChems((l) => l.filter((_, k) => k !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-secondary mt-2 !py-2" onClick={() => setChems((l) => [...l, { name: '', quantity: '', unit: 'ml' }])}>
          <Plus className="h-4 w-4" /> Add chemical
        </button>
      </div>

      <Field label="Findings (optional)">
        <textarea className="input min-h-[64px]" value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="Activity seen, infestation level, entry points…" />
      </Field>
      <Field label="Recommendations for the customer (optional)">
        <textarea className="input min-h-[64px]" value={recs} onChange={(e) => setRecs(e.target.value)} placeholder="Seal gaps, fix leaks, storage advice…" />
      </Field>

      <div className="rounded-2xl bg-slate-50 p-4">
        <p className="text-sm font-semibold">Customer sign-off (optional)</p>
        <p className="mb-3 text-xs text-muted">Hand the phone to the customer to sign with a finger. If nobody is available, leave this blank.</p>
        <Field label="Customer name">
          <input className="input" value={signer} onChange={(e) => setSigner(e.target.value)} />
        </Field>
        <div className="mt-3">
          <p className="label">Signature</p>
          <SignaturePad ref={pad} onInk={() => setHasInk(true)} />
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>{existing?.signature_path && !hasInk ? 'A signature is already saved. Sign again to replace it.' : 'Sign inside the box.'}</span>
            <button
              type="button"
              className="font-semibold text-brand"
              onClick={() => {
                pad.current?.clear()
                setHasInk(false)
              }}
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      <button type="button" className="btn btn-primary btn-lg !min-h-[52px] !text-base" disabled={busy} onClick={() => void save()}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} {existing ? 'Update service report' : 'Save service report'}
      </button>
      {!existing && <Notice tone="warn">The service report must be saved before you can complete the job.</Notice>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Read-only report with print / save-as-PDF                            */
/* ------------------------------------------------------------------ */
export function ServiceReportView({ assignment, workerName }: { assignment: Assignment; workerName?: string }) {
  const { data: report, loading } = useAsync(() => getServiceReport(assignment.id), [assignment.id, assignment.updated_at])
  const sigPath = report?.signature_path ?? null
  const { data: urls } = useAsync(() => signedUrls(sigPath ? [sigPath] : []), [sigPath])

  if (loading && !report) return <p className="py-4 text-sm text-muted">Loading report…</p>
  if (!report) return <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted">No service report was submitted for this job.</p>

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-muted">Use “Save as PDF” in the print dialog to download the report.</p>
        <button className="btn btn-secondary shrink-0" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / PDF
        </button>
      </div>

      <article className="print-area rounded-2xl border border-slate-200 bg-white p-5 text-sm" data-testid="service-report-view">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <p className="flex items-center gap-2 text-base font-bold text-brand">
              <FileText className="h-5 w-5" /> Pest Control Service Report
            </p>
            <p className="mt-0.5 text-xs text-muted">Report no. {assignment.id.slice(0, 8).toUpperCase()}</p>
          </div>
          <p className="text-right text-xs text-muted">
            {fmtDate(assignment.assignment_date)}
            <br />
            {fmtTime(assignment.reporting_time)}
          </p>
        </header>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <Item label="Customer" value={assignment.customer_name ?? '—'} />
          <Item label="Phone" value={assignment.customer_phone ?? '—'} />
          <Item label="Service" value={assignment.task_type} />
          <Item label="Technician" value={workerName ?? assignment.worker?.full_name ?? '—'} />
          <Item label="Site address" value={assignment.address} wide />
          <Item label="Time on site" value={`${fmtDateTime(assignment.started_at)} → ${fmtDateTime(assignment.completed_at)} (${fmtDuration(assignment.started_at, assignment.completed_at)})`} wide />
        </dl>

        <Section title="Areas treated">{report.areas_treated}</Section>

        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">Chemicals used</h3>
          {report.chemicals.length === 0 ? (
            <p className="mt-1">No chemicals used.</p>
          ) : (
            <table className="mt-1 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-muted">
                  <th className="py-1 font-medium">Product</th>
                  <th className="py-1 text-right font-medium">Quantity</th>
                </tr>
              </thead>
              <tbody>
                {report.chemicals.map((c, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5">{c.name}</td>
                    <td className="py-1.5 text-right">
                      {c.quantity} {c.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {report.findings && <Section title="Findings">{report.findings}</Section>}
        {report.recommendations && <Section title="Recommendations">{report.recommendations}</Section>}

        <div className="mt-5 grid grid-cols-2 gap-6 border-t border-slate-200 pt-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Customer sign-off</p>
            {sigPath && urls?.[sigPath] ? (
              <img src={urls[sigPath]} alt="Customer signature" className="mt-1 h-20 object-contain" />
            ) : (
              <p className="mt-2 text-muted">{sigPath ? 'Loading signature…' : 'Not signed'}</p>
            )}
            <p className="mt-1 text-xs">{report.signer_name ?? ''}</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Technician</p>
            <p className="mt-2 font-medium">{workerName ?? assignment.worker?.full_name ?? '—'}</p>
          </div>
        </div>
      </article>
    </div>
  )
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}
function Section({ title, children }: { title: string; children: string }) {
  return (
    <div className="mt-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">{title}</h3>
      <p className="mt-1 whitespace-pre-wrap">{children}</p>
    </div>
  )
}

export type { ServiceReport }
