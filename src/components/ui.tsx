import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardList, Eye, Inbox, Info, Navigation, Play, Repeat, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { JobStatus } from '../lib/types'
import { STATUS_LABEL, STATUS_STYLE } from '../lib/format'

/** Loading placeholder: skeleton rows that mimic the page, with an accessible label. */
export function Spinner({ label }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-2">
      <span className="sr-only">{label ?? 'Loading…'}</span>
      <div className="skeleton h-5 w-40" />
      <div className="card divide-y divide-line">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="space-y-2">
              <div className="skeleton h-4 w-44" />
              <div className="skeleton h-3 w-64 max-w-[60vw]" />
            </div>
            <div className="skeleton h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function Avatar({ name, size = 36, tone = 'navy' }: { name: string; size?: number; tone?: 'navy' | 'light' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${tone === 'navy' ? 'bg-char text-lime' : 'bg-white/15 text-white'}`}
    >
      {initials || '?'}
    </span>
  )
}

export function OverdueBadge() {
  return <span className="inline-flex rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-bad ring-1 ring-inset ring-red-200">Overdue</span>
}

export function SeriesBadge({ no, total }: { no: number | null; total: number | null }) {
  if (!no) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200" title="Repeating job">
      <Repeat className="h-3 w-3" /> {no}/{total}
    </span>
  )
}

export function ErrorBox({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // A message that appears off-screen (a long form on a phone) looks like "nothing happened", so bring it into view.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [])
  return (
    <div ref={ref} role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-bad">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function Notice({ tone, children }: { tone: 'info' | 'warn' | 'ok' | 'bad'; children: ReactNode }) {
  const cls = {
    info: 'border-sky-200 bg-sky-50 text-sky-800',
    warn: 'border-amber-200 bg-amber-50 text-amber-800',
    ok: 'border-emerald-200 bg-emerald-50 text-ok',
    bad: 'border-red-200 bg-red-50 text-bad',
  }[tone]
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-muted">
        <Inbox className="h-6 w-6" />
      </span>
      <p className="text-base font-semibold text-ink">{title}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
}

const JOB_ICON: Record<JobStatus, LucideIcon> = {
  assigned: ClipboardList,
  on_the_way: Navigation,
  in_progress: Play,
  awaiting_review: Eye,
  completed: CheckCircle2,
  issue_reported: AlertTriangle,
  cancelled: X,
}

/** Rounded status tile used at the left of job cards: the icon says where the job is at a glance. */
export function JobIcon({ status, overdue, size = 44 }: { status: JobStatus; overdue?: boolean; size?: number }) {
  const Icon = JOB_ICON[status]
  const tone = overdue || status === 'issue_reported' ? 'bg-bad/15 text-bad' : status === 'completed' ? 'bg-ok/15 text-ok' : status === 'in_progress' ? 'bg-warn/20 text-amber-700' : 'bg-char text-lime'
  return (
    <span aria-hidden="true" style={{ width: size, height: size }} className={`inline-flex shrink-0 items-center justify-center rounded-2xl ${tone}`}>
      <Icon className="h-5 w-5" />
    </span>
  )
}

/** Reporting time as a compact dark chip. */
export function TimeChip({ time, late }: { time: string; late?: boolean }) {
  return <span className={`num inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${late ? 'bg-bad text-white' : 'bg-char text-lime'}`}>{time}</span>
}

export function PriorityBadge({ priority }: { priority: 'normal' | 'urgent' }) {
  if (priority !== 'urgent') return null
  return <span className="inline-flex rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-bad ring-1 ring-inset ring-red-200">Urgent</span>
}

/** Labelled form row. A direct <input>/<select>/<textarea> child is linked to its label automatically;
 *  for composite children pass htmlFor and set the matching id on the control. */
export function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  const auto = useId()
  let id = htmlFor
  let content = children
  if (!id && isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type)) {
    const existing = (children.props as { id?: string }).id
    id = existing ?? auto
    content = existing ? children : cloneElement(children as ReactElement<{ id?: string }>, { id })
  }
  return (
    <div>
      {id ? (
        <label htmlFor={id} className="label">
          {label}
        </label>
      ) : (
        <p className="label">{label}</p>
      )}
      {content}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-deep/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-pop sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="rounded-lg p-1.5 text-muted hover:bg-slate-100" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null
  const max = Math.max(1, ...values)
  const w = 84
  const h = 28
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - (v / max) * (h - 8)}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function StatCard({
  label,
  value,
  sub,
  tone,
  icon: Icon,
  trend,
  spark,
}: {
  label: string
  value: number | string
  sub?: string
  tone?: 'ok' | 'warn' | 'bad'
  icon?: LucideIcon
  /** Change versus yesterday. goodWhenUp=false means an increase is bad news (e.g. overdue jobs). */
  trend?: { delta: number; goodWhenUp?: boolean }
  spark?: number[]
}) {
  const color = tone === 'ok' ? 'text-lime' : tone === 'warn' ? 'text-amber-300' : tone === 'bad' ? 'text-red-400' : 'text-white'
  const stroke = tone === 'ok' ? '#B4E28A' : tone === 'warn' ? '#FCD34D' : tone === 'bad' ? '#F87171' : '#B4E28A'
  const chip = tone === 'bad' ? 'bg-red-400/15 text-red-300' : tone === 'warn' ? 'bg-amber-300/15 text-amber-300' : 'bg-lime/15 text-lime'
  const good = trend ? (trend.goodWhenUp === false ? trend.delta <= 0 : trend.delta >= 0) : true
  return (
    <div className="card card-dark rounded-3xl p-4 transition hover:-translate-y-0.5 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-h-[2.4rem] text-[13px] font-medium leading-snug text-white/60">{label}</p>
        {Icon && (
          <span className={`flex h-9 w-9 items-center justify-center rounded-full ${chip}`}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className={`num text-4xl font-semibold tracking-tight ${color}`}>{value}</p>
        {spark && <Sparkline values={spark} color={stroke} />}
      </div>
      {trend && trend.delta !== 0 && (
        <p className={`mt-1.5 text-xs font-semibold ${good ? 'text-lime' : 'text-red-300'}`}>
          {trend.delta > 0 ? '▲' : '▼'} {Math.abs(trend.delta)} vs yesterday
        </p>
      )}
      {sub && <p className="mt-1 text-xs text-white/55">{sub}</p>}
    </div>
  )
}

/* ---------------- Toasts ---------------- */
type ToastKind = 'success' | 'error' | 'info'
interface ToastItem {
  id: number
  msg: string
  kind: ToastKind
}
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => undefined)
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((msg: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random()
    setItems((p) => [...p, { id, msg, kind }].slice(-3))
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), 4500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex max-w-md items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
              t.kind === 'error' ? 'bg-bad' : t.kind === 'info' ? 'bg-navy' : 'bg-ok'
            }`}
          >
            {t.kind === 'error' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
