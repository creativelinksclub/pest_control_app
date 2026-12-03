import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Archive, Loader2, MapPin, Phone, Plus, RotateCcw, Search } from 'lucide-react'
import { listAssignments, listCustomers, saveCustomer, setCustomerActive } from '../../lib/api'
import { errMsg, useAsync } from '../../lib/hooks'
import { fmtDate, todayISO } from '../../lib/format'
import type { Customer } from '../../lib/types'
import { EmptyState, ErrorBox, Field, Modal, PageHeader, Spinner, StatusBadge, useToast } from '../../components/ui'
import { MapPicker } from '../../components/Maps'
import type { LatLng } from '../../components/Maps'

interface Draft {
  id: string | null
  name: string
  phone: string
  address: string
  pin: LatLng | null
  notes: string
}
const blank: Draft = { id: null, name: '', phone: '', address: '', pin: null, notes: '' }

export default function Customers() {
  const toast = useToast()
  const today = todayISO()
  const [q, setQ] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { data, loading, error: loadError, reload } = useAsync(async () => {
    const [customers, jobs] = await Promise.all([listCustomers(), listAssignments({ newestFirst: true, limit: 500 })])
    return { customers, jobs }
  }, [])

  const rows = useMemo(() => {
    if (!data) return []
    const term = q.trim().toLowerCase()
    return data.customers
      .filter((c) => (showArchived ? true : c.active))
      .filter((c) => !term || c.name.toLowerCase().includes(term) || (c.phone ?? '').includes(term) || (c.address ?? '').toLowerCase().includes(term))
      .map((c) => {
        const mine = data.jobs.filter((j) => j.customer_id === c.id && j.status !== 'cancelled')
        const last = mine.filter((j) => j.assignment_date <= today).sort((a, b) => b.assignment_date.localeCompare(a.assignment_date))[0]
        const next = mine.filter((j) => j.assignment_date > today || (j.assignment_date === today && ['assigned', 'on_the_way'].includes(j.status))).sort((a, b) => a.assignment_date.localeCompare(b.assignment_date))[0]
        return { c, visits: mine.length, last, next }
      })
  }, [data, q, showArchived, today])

  const open = (c: Customer | null) => {
    setError('')
    setDraft(c ? { id: c.id, name: c.name, phone: c.phone ?? '', address: c.address ?? '', pin: c.latitude != null && c.longitude != null ? { lat: c.latitude, lng: c.longitude } : null, notes: c.notes ?? '' } : { ...blank })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft) return
    if (!draft.name.trim()) return setError('Enter the customer name.')
    setBusy(true)
    setError('')
    try {
      await saveCustomer({ id: draft.id, name: draft.name, phone: draft.phone, address: draft.address, lat: draft.pin?.lat ?? null, lng: draft.pin?.lng ?? null, notes: draft.notes })
      toast(draft.id ? 'Customer updated.' : 'Customer added.')
      setDraft(null)
      reload()
    } catch (e2) {
      setError(errMsg(e2))
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (c: Customer) => {
    try {
      await setCustomerActive(c.id, !c.active)
      toast(c.active ? 'Customer archived. Their history is kept.' : 'Customer restored.')
      reload()
    } catch (e) {
      toast(errMsg(e), 'error')
    }
  }

  const history = draft?.id && data ? data.jobs.filter((j) => j.customer_id === draft.id).slice(0, 8) : []

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Saved sites and contacts. Pick one when assigning a task to fill in the details."
        action={
          <button className="btn btn-primary" onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> Add customer
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input className="input !pl-10" aria-label="Search customers" placeholder="Search name, phone or address" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" className="h-4 w-4" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
      </div>

      {loading && !data && <Spinner />}
      {loadError && <ErrorBox>{loadError}</ErrorBox>}
      {data && rows.length === 0 && (
        <EmptyState title={data.customers.length === 0 ? 'No customers yet' : 'No customers match'} hint={data.customers.length === 0 ? 'Add your first customer to reuse their details on every job.' : 'Try a different search.'} />
      )}

      {rows.length > 0 && (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[2fr_1.4fr_.8fr_1.2fr_1.2fr_auto] gap-4 border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted md:grid">
            <span>Customer</span>
            <span>Phone</span>
            <span>Visits</span>
            <span>Last visit</span>
            <span>Next visit</span>
            <span className="w-20" />
          </div>
          <ul className="divide-y divide-slate-100">
            {rows.map(({ c, visits, last, next }) => (
              <li key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 md:grid md:grid-cols-[2fr_1.4fr_.8fr_1.2fr_1.2fr_auto] ${c.active ? '' : 'opacity-60'}`}>
                <button className="min-w-0 text-left" onClick={() => open(c)}>
                  <span className="block font-semibold hover:underline">{c.name}</span>
                  <span className="block truncate text-sm text-muted">{c.address ?? 'No address saved'}</span>
                </button>
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <Phone className="h-3.5 w-3.5" /> {c.phone ?? '—'}
                </span>
                <span className="text-sm">{visits}</span>
                <span className="text-sm text-muted">{last ? fmtDate(last.assignment_date) : '—'}</span>
                <span className="text-sm text-muted">{next ? fmtDate(next.assignment_date) : '—'}</span>
                <button className="btn btn-ghost !px-2 !py-1.5 text-xs" onClick={() => void toggle(c)} aria-label={`${c.active ? 'Archive' : 'Restore'} ${c.name}`}>
                  {c.active ? <Archive className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />} {c.active ? 'Archive' : 'Restore'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {draft && (
        <Modal title={draft.id ? 'Edit customer' : 'Add customer'} onClose={() => setDraft(null)}>
          <form onSubmit={submit} className="space-y-4">
            {error && <ErrorBox>{error}</ErrorBox>}
            <Field label="Name">
              <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input className="input" type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            </Field>
            <Field label="Address">
              <textarea className="input min-h-[70px]" value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
            </Field>
            <div>
              <p className="label">
                <MapPin className="mr-1 inline h-4 w-4" />
                Site location (optional)
              </p>
              <MapPicker value={draft.pin} onChange={(v) => setDraft({ ...draft, pin: v })} />
            </div>
            <Field label="Notes (gate codes, pets, access times)">
              <textarea className="input min-h-[60px]" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </Field>
            {history.length > 0 && (
              <div>
                <p className="label">Visit history</p>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {history.map((j) => (
                    <li key={j.id}>
                      <Link to={`/supervisor/jobs/${j.id}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                        <span>
                          {fmtDate(j.assignment_date)} · {j.task_type}
                        </span>
                        <StatusBadge status={j.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save customer
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
