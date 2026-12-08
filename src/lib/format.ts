import type { Assignment, JobStatus, Outcome, RepeatOption } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date as YYYY-MM-DD. */
export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const todayISO = () => toISO(new Date())

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
/** Monday of the week containing the date. */
export function weekStart(iso: string): string {
  const d = parseISO(iso)
  const diff = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - diff)
  return toISO(d)
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return parseISO(iso).toLocaleDateString('en-IN', opts)
}
export function fmtWeekday(iso: string): string {
  return parseISO(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}
/** "14:30:00" -> "2:30 PM" */
export function fmtTime(t: string | null | undefined): string {
  if (!t) return '—'
  const [h, m] = t.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${ap}`
}
export function fmtDateTime(ts: string | null | undefined): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}
export function fmtClock(ts: string | null | undefined): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Good Morning'
  if (h < 17) return 'Good Afternoon'
  return 'Good Evening'
}

export const STATUS_LABEL: Record<JobStatus, string> = {
  assigned: 'Assigned',
  on_the_way: 'On the Way',
  in_progress: 'In Progress',
  awaiting_review: 'Awaiting Review',
  completed: 'Completed',
  issue_reported: 'Issue Reported',
  cancelled: 'Cancelled',
}

export const STATUS_STYLE: Record<JobStatus, string> = {
  assigned: 'bg-slate-100 text-slate-700 ring-slate-200',
  on_the_way: 'bg-sky-50 text-sky-700 ring-sky-200',
  in_progress: 'bg-amber-50 text-amber-700 ring-amber-200',
  awaiting_review: 'bg-violet-50 text-violet-700 ring-violet-200',
  completed: 'bg-emerald-50 text-ok ring-emerald-200',
  issue_reported: 'bg-red-50 text-bad ring-red-200',
  cancelled: 'bg-slate-100 text-slate-500 ring-slate-200 line-through',
}

export const OUTCOME_LABEL: Record<Outcome, string> = {
  completed: 'Completed',
  unable_to_complete: 'Unable to Complete',
  customer_unavailable: 'Customer Unavailable',
  other_issue: 'Other Issue',
}

/** Used only if the saved list cannot be loaded (for example before the latest schema.sql has been run). */
export const DEFAULT_TASK_TYPES = [
  'General Pest Control',
  'Cockroach Treatment',
  'Termite Treatment',
  'Rodent Control',
  'Mosquito Treatment',
  'Bed Bug Treatment',
  'Ant Treatment',
]

/** Built into the list for everyone. The supervisor describes the task in a note. */
export const OTHER_TYPE = 'Other'

/** "Other: Bat removal" is how a described Other task is stored. */
export function splitTaskType(t: string): { type: string; note: string } {
  const m = t.match(/^other\s*:\s*(.*)$/i)
  return m ? { type: OTHER_TYPE, note: m[1] } : { type: t, note: '' }
}

/** Directions to the pinned spot, or a Google Maps search for the address when no location was pinned. */
export function mapsDirectionsUrl(lat: number | null, lng: number | null, address?: string): string {
  if (lat != null && lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address ?? '')}`
}

export const REPEAT_LABEL: Record<RepeatOption, string> = {
  none: 'Does not repeat',
  weekly: 'Every week',
  monthly: 'Every month',
  quarterly: 'Every 3 months',
  yearly: 'Every year',
}

export const CHEMICAL_UNITS = ['ml', 'l', 'g', 'kg', 'pcs']

/** A job that has not been started and whose reporting time passed more than 15 minutes ago. */
export function isOverdue(a: Pick<Assignment, 'status' | 'assignment_date' | 'reporting_time'>, now = new Date()): boolean {
  if (a.status !== 'assigned' && a.status !== 'on_the_way') return false
  const due = parseISO(a.assignment_date)
  const [h, m] = a.reporting_time.split(':').map(Number)
  due.setHours(h, m, 0, 0)
  return now.getTime() - due.getTime() > 15 * 60 * 1000
}

/** Great-circle distance in km. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

export function fmtDuration(fromTs: string | null | undefined, toTs: string | null | undefined): string {
  if (!fromTs || !toTs) return '—'
  const mins = Math.max(0, Math.round((new Date(toTs).getTime() - new Date(fromTs).getTime()) / 60000))
  const h = Math.floor(mins / 60)
  return h > 0 ? `${h} h ${mins % 60} min` : `${mins} min`
}

export function telUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}
