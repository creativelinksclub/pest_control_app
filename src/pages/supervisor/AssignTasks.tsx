import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Pencil, Plus, Repeat, Send, Settings2, X } from 'lucide-react'
import { addTaskType, cancelAssignment, createAssignment, editAssignment, getAssignment, getTaskTypes, listAssignments, listMyWorkers, removeTaskType } from '../../lib/api'
import { errMsg, useAsync } from '../../lib/hooks'
import { DEFAULT_TASK_TYPES, fmtDate, fmtTime, isOverdue, OTHER_TYPE, REPEAT_LABEL, splitTaskType, todayISO } from '../../lib/format'
import type { Assignment, RepeatOption } from '../../lib/types'
import { EmptyState, ErrorBox, Field, Modal, PageHeader, PriorityBadge, Spinner, StatusBadge, useToast } from '../../components/ui'
import { MapPicker } from '../../components/Maps'
import type { LatLng } from '../../components/Maps'

interface FormState {
  worker: string
  taskType: string
  taskNote: string
  customerId: string
  customer: string
  customerPhone: string
  address: string
  pin: LatLng | null
  date: string
  time: string
  instructions: string
  priority: 'normal' | 'urgent'
  repeat: RepeatOption
  repeatCount: number
}

/** The next half hour from now, as HH:MM (so a job made in the evening does not default to 09:00 AM). */
function nextHalfHour(): string {
  const d = new Date(Date.now() + 30 * 60000)
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0)
  if (d.getDate() !== new Date().getDate()) return '09:00' // past midnight: fall back to a morning start
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const blank = (): FormState => ({
  worker: '',
  taskType: DEFAULT_TASK_TYPES[0],
  taskNote: '',
  customerId: '',
  customer: '',
  customerPhone: '',
  address: '',
  pin: null,
  date: todayISO(),
  time: nextHalfHour(),
  instructions: '',
  priority: 'normal',
  repeat: 'none',
  repeatCount: 4,
})

/** Add or remove the task (pest) types offered in the list. Jobs already created keep their type. */
function TaskTypesModal({ types, onClose, onChanged }: { types: string[]; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      toast(done)
      onChanged()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Task types" onClose={onClose}>
      <div className="space-y-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return setError('Enter a task type name.')
            void run(() => addTaskType(name), `${name.trim()} added.`).then(() => setName(''))
          }}
        >
          <input className="input flex-1" aria-label="New task type" placeholder="e.g. Bird Proofing" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Plus className="h-4 w-4" /> Add
          </button>
        </form>
        <ul className="divide-y divide-line rounded-2xl border border-line" data-testid="task-type-list">
          {types.map((t) => (
            <li key={t} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 truncate text-sm font-medium">{t}</span>
              <button
                type="button"
                className="rounded-full p-1.5 text-muted hover:bg-bad/10 hover:text-bad"
                aria-label={`Remove ${t}`}
                title={`Remove ${t}`}
                disabled={busy}
                onClick={() => void run(() => removeTaskType(t), `${t} removed.`)}
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 bg-black/[0.03] px-4 py-2.5 text-sm text-muted">
            <span>{OTHER_TYPE}</span>
            <span className="text-xs">Always available. You describe the task.</span>
          </li>
        </ul>
        <p className="text-xs text-muted">Removing a type only changes this list. Jobs already created keep their type.</p>
        <div className="flex justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default function AssignTasks() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<FormState>(blank())
  const [editing, setEditing] = useState<Assignment | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cancelJob, setCancelJob] = useState<Assignment | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelSeries, setCancelSeries] = useState(false)
  const [mapKey, setMapKey] = useState(0)
  const [managing, setManaging] = useState(false)

  const { data: workers } = useAsync(listMyWorkers, [])
  const { data: savedTypes, error: typesError, reload: reloadTypes } = useAsync(getTaskTypes, [])
  const types = savedTypes ?? (typesError ? DEFAULT_TASK_TYPES : [])
  const { data: upcoming, loading, reload } = useAsync(() => listAssignments({ from: todayISO() }), [])

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  const startEdit = (a: Assignment) => {
    setEditing(a)
    setForm({
      worker: a.worker_id,
      taskType: splitTaskType(a.task_type).type,
      taskNote: splitTaskType(a.task_type).note,
      customerId: a.customer_id ?? '',
      customer: a.customer_name ?? '',
      customerPhone: a.customer_phone ?? '',
      address: a.address,
      pin: a.latitude != null && a.longitude != null ? { lat: a.latitude, lng: a.longitude } : null,
      date: a.assignment_date,
      time: a.reporting_time.slice(0, 5),
      instructions: a.instructions ?? '',
      priority: a.priority,
      repeat: 'none',
      repeatCount: 4,
    })
    setMapKey((k) => k + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const reset = () => {
    setEditing(null)
    setForm(blank())
    setMapKey((k) => k + 1)
    setError('')
    if (params.get('edit')) setParams({}, { replace: true })
  }

  // Deep link from the job screen: /supervisor/assign?edit=<id>
  const editId = params.get('edit')
  useEffect(() => {
    if (!editId) return
    getAssignment(editId)
      .then((a) => {
        if (a.status === 'assigned' || a.status === 'on_the_way') startEdit(a)
        else toast('This assignment can no longer be edited.', 'error')
      })
      .catch((e) => toast(errMsg(e), 'error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!form.worker) return setError('Select a worker.')
    if (form.taskType === OTHER_TYPE && form.taskNote.trim().length < 2) return setError('Describe the task: you chose Other.')
    if (!form.customer.trim()) return setError('Enter the customer name.')
    if (form.customerPhone.replace(/\D/g, '').length < 6) return setError('Enter the customer phone number.')
    if (!form.address.trim()) return setError('Enter the complete work address.')
    if (!form.date || !form.time) return setError('Choose the assignment date and reporting time.')

    const input = {
      worker: form.worker,
      taskType: form.taskType === OTHER_TYPE ? `${OTHER_TYPE}: ${form.taskNote.trim().replace(/\s+/g, ' ')}` : form.taskType,
      customerId: form.customerId || null,
      customer: form.customer,
      customerPhone: form.customerPhone,
      address: form.address,
      lat: form.pin?.lat ?? null,
      lng: form.pin?.lng ?? null,
      date: form.date,
      time: form.time,
      instructions: form.instructions,
      priority: form.priority,
      repeat: form.repeat,
      repeatCount: form.repeatCount,
    }
    setBusy(true)
    try {
      if (editing) {
        await editAssignment(editing.id, input)
        toast('Assignment updated. The worker has been notified.')
      } else {
        await createAssignment(input)
        const name = workers?.find((w) => w.profile_id === form.worker)?.profile.full_name ?? 'the worker'
        toast(form.repeat === 'none' ? `Task assigned to ${name}. They have been notified.` : `${form.repeatCount} visits scheduled for ${name}. They have been notified.`)
      }
      reset()
      reload()
    } catch (e2) {
      setError(errMsg(e2))
    } finally {
      setBusy(false)
    }
  }

  const doCancel = async () => {
    if (!cancelJob) return
    setBusy(true)
    try {
      await cancelAssignment(cancelJob.id, cancelReason, cancelSeries)
      toast(cancelSeries ? 'This and later visits were cancelled. They stay in history.' : 'Assignment cancelled. It stays in history.')
      if (editing?.id === cancelJob.id) reset()
      setCancelJob(null)
      setCancelReason('')
      setCancelSeries(false)
      reload()
    } catch (e) {
      toast(errMsg(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const activeWorkers = (workers ?? []).filter((w) => w.profile.active)

  return (
    <div>
      <PageHeader title={editing ? 'Edit Assignment' : 'Assign Task'} subtitle={editing ? 'Changes notify the worker. Only jobs that have not started can be edited.' : 'Create a job and send it to a worker.'} />

      <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6">

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Select Worker">
            <select className="input" value={form.worker} onChange={(e) => set('worker', e.target.value)} disabled={!!editing}>
              <option value="">Choose an active worker…</option>
              {activeWorkers.map((w) => (
                <option key={w.profile_id} value={w.profile_id}>
                  {w.profile.full_name} ({w.profile.employee_id})
                </option>
              ))}
            </select>
          </Field>
          <div>
            <Field label="Task Type">
              <select className="input" value={form.taskType} onChange={(e) => set('taskType', e.target.value)}>
                {form.taskType !== OTHER_TYPE && !types.includes(form.taskType) && <option>{form.taskType}</option>}
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
                <option>{OTHER_TYPE}</option>
              </select>
            </Field>
            <button type="button" className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-dark hover:underline" onClick={() => setManaging(true)}>
              <Settings2 className="h-4 w-4" /> Add or remove task types
            </button>
          </div>
          {form.taskType === OTHER_TYPE && (
            <Field label="Describe the task" hint="Required for Other. The worker sees this as the task.">
              <input className="input" value={form.taskNote} maxLength={80} onChange={(e) => set('taskNote', e.target.value)} placeholder="e.g. Bat removal from attic" />
            </Field>
          )}
          <Field label="Customer / Site Name" hint="Required">
            <input className="input" aria-required="true" value={form.customer} onChange={(e) => set('customer', e.target.value)} />
          </Field>
          <Field label="Customer Phone" hint="Required. The worker can tap it to call.">
            <input className="input" type="tel" inputMode="tel" aria-required="true" value={form.customerPhone} onChange={(e) => set('customerPhone', e.target.value)} />
          </Field>
          <Field label="Priority">
            <div className="grid grid-cols-2 gap-2">
              {(['normal', 'urgent'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => set('priority', p)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition ${
                    form.priority === p ? (p === 'urgent' ? 'border-bad bg-bad text-white' : 'border-brand bg-brand text-white') : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </Field>
        </div>

        <Field label="Work Address">
          <textarea className="input min-h-[80px]" value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Building, street, area, city, PIN code" />
        </Field>

        <div>
          <p className="label">Work Location (optional)</p>
          <p className="mb-2 text-sm text-muted">Pin the spot or paste a Google Maps link. You can assign the job without it; the worker's Directions button then searches the address.</p>
          <MapPicker key={mapKey} value={form.pin} onChange={(v) => set('pin', v)} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Assignment Date">
            <input className="input" type="date" value={form.date} min={editing ? undefined : todayISO()} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Reporting Time">
            <input className="input" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} />
          </Field>
        </div>

        {!editing && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Repeat">
              <select className="input" value={form.repeat} onChange={(e) => set('repeat', e.target.value as RepeatOption)}>
                {(Object.keys(REPEAT_LABEL) as RepeatOption[]).map((r) => (
                  <option key={r} value={r}>
                    {REPEAT_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
            {form.repeat !== 'none' && (
              <Field label="Total visits (including the first)" hint="Each visit is a separate job with its own photos, report and review.">
                <input className="input" type="number" min={2} max={12} value={form.repeatCount} onChange={(e) => set('repeatCount', Math.max(2, Math.min(12, Number(e.target.value) || 2)))} />
              </Field>
            )}
          </div>
        )}

        <Field label="Work Instructions (optional)">
          <textarea className="input min-h-[80px]" value={form.instructions} onChange={(e) => set('instructions', e.target.value)} placeholder="Gate code, areas to focus on, customer requests…" />
        </Field>

        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary px-6 py-3 text-base" disabled={busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} {editing ? 'Save Changes' : 'Submit Assignment'}
          </button>
          {editing && (
            <button type="button" className="btn btn-secondary px-6 py-3 text-base" onClick={reset}>
              <X className="h-5 w-5" /> Stop editing
            </button>
          )}
        </div>
      </form>

      <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold">Upcoming Assignments</h2>
        {loading && !upcoming && <Spinner />}
        {upcoming && upcoming.length === 0 && <EmptyState title="No upcoming assignments" />}
        <div className="space-y-3">
          {(upcoming ?? []).map((j) => {
            const editable = j.status === 'assigned' || j.status === 'on_the_way'
            const cancellable = !['completed', 'cancelled', 'awaiting_review'].includes(j.status)
            return (
              <div key={j.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{j.worker?.full_name}</span>
                    <span className="text-muted">· {j.task_type}</span>
                    <PriorityBadge priority={j.priority} />
                    {j.series_no && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        <Repeat className="h-3 w-3" /> {j.series_no}/{j.series_total}
                      </span>
                    )}
                    {isOverdue(j) && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-bad ring-1 ring-inset ring-red-200">Overdue</span>}
                    <StatusBadge status={j.status} />
                  </div>
                  <p className="mt-1 truncate text-sm text-muted">
                    {fmtDate(j.assignment_date)} · {fmtTime(j.reporting_time)} · {j.address}
                  </p>
                </div>
                <div className="flex gap-2">
                  {editable && (
                    <button className="btn btn-secondary" onClick={() => startEdit(j)}>
                      <Pencil className="h-4 w-4" /> Edit
                    </button>
                  )}
                  {cancellable && (
                    <button className="btn btn-secondary !text-bad" onClick={() => setCancelJob(j)}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {managing && (
        <TaskTypesModal
          types={types}
          onClose={() => setManaging(false)}
          onChanged={() => {
            reloadTypes()
          }}
        />
      )}

      {cancelJob && (
        <Modal title="Cancel this assignment?" onClose={() => setCancelJob(null)}>
          <p className="mb-3 text-sm text-muted">
            {cancelJob.task_type} for {cancelJob.worker?.full_name} on {fmtDate(cancelJob.assignment_date)}. The worker is notified and the assignment is kept in history.
          </p>
          <Field label="Reason (optional)">
            <textarea className="input" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          </Field>
          {cancelJob.series_id && (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={cancelSeries} onChange={(e) => setCancelSeries(e.target.checked)} />
              <span>Also cancel all later visits of this repeating job that have not started.</span>
            </label>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn btn-secondary" onClick={() => { setCancelJob(null); setCancelSeries(false) }}>
              Keep assignment
            </button>
            <button className="btn btn-danger" onClick={() => void doCancel()} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Cancel assignment
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
