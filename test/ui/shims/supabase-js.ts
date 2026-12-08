// In-memory stand-in for @supabase/supabase-js used ONLY by the preview/test harness.
// It mirrors the rules that supabase/schema.sql enforces (those rules are tested separately on real Postgres).
/* eslint-disable @typescript-eslint/no-explicit-any */

type Row = Record<string, any>
export interface MockDB {
  profiles: Row[]
  supervisors: Row[]
  workers: Row[]
  assignments: Row[]
  job_updates: Row[]
  job_photos: Row[]
  notifications: Row[]
  password_reset_requests: Row[]
  customers: Row[]
  task_types: Row[]
  service_reports: Row[]
  attendance: Row[]
  objects: Record<string, string>
  passwords: Record<string, string>
}

const uid = () => (crypto as any).randomUUID() as string
const sid = () => 'seed-' + String(++seedCounter).padStart(4, '0')
let seedCounter = 0
const nowISO = () => new Date().toISOString()
const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/* ---------- data store + cross-frame sync ----------
 * Each app instance (e.g. the supervisor iframe and the worker iframe in the preview page) keeps its own copy of the
 * demo data. After every change it posts a snapshot to the parent page, which relays it to the other instance.
 * (Sandboxed iframes cannot share JS objects, but postMessage always works.) */
const store: { db: MockDB; listeners: ((n: Row) => void)[] } = { db: null as unknown as MockDB, listeners: [] }
const DB = (): MockDB => store.db
export function commit() {
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage({ pest: 'sync', db: store.db }, '*')
  } catch { /* ignore */ }
}
let sidN = 0
export function seed(): MockDB {
  seedCounter = 0
  const today = new Date()
  const d = (n: number) => { const x = new Date(today); x.setDate(x.getDate() + n); return isoDate(x) }
  const mk = (id: string, emp: string, name: string, phone: string, role: string) => ({ id, employee_id: emp, full_name: name, phone, role, active: true })
  const profiles = [
    mk('s1', 'S001', 'Asha Rao', '9800000001', 'supervisor'),
    mk('s2', 'S002', 'Vikram Shah', '9800000002', 'supervisor'),
    mk('w1', 'W001', 'Ravi Kumar', '9811111111', 'worker'),
    mk('w2', 'W002', 'Meena Iyer', '9822222222', 'worker'),
    mk('w3', 'W003', 'Imran Khan', '9833333333', 'worker'),
    mk('w9', 'W009', 'Other Team Worker', '9899999999', 'worker'),
  ]
  const job = (id: string, w: string, type: string, cust: string, addr: string, lat: number, lng: number, date: string, time: string, status: string, extra: Row = {}) => ({
    id, supervisor_id: 's1', worker_id: w, task_type: type, customer_name: cust, address: addr, latitude: lat, longitude: lng,
    customer_id: null, customer_phone: null, series_id: null, series_no: null, series_total: null, start_latitude: null, start_longitude: null, end_latitude: null, end_longitude: null,
    assignment_date: date, reporting_time: time, instructions: null, priority: 'normal', status, started_at: null, completed_at: null,
    outcome: null, worker_remarks: null, supervisor_remarks: null, reviewed_at: null, flagged_for_admin: false, more_photos_requested: false,
    cancelled_at: null, cancel_reason: null, created_at: nowISO(), ...extra,
  })
  const at = (n: number, h: number, m: number) => { const x = new Date(today); x.setDate(x.getDate() + n); x.setHours(h, m, 0, 0); return x.toISOString() }
  const assignments = [
    job('j1', 'w1', 'Cockroach Treatment', 'Sunrise Apartments', 'Block B, 14 MG Road, Indiranagar, Bengaluru 560038', 12.9784, 77.6408, d(0), '10:00:00', 'assigned', { instructions: 'Kitchen and utility area. Gate code 4821.', priority: 'urgent', customer_id: 'c1', customer_phone: '9845012345' }),
    job('j2', 'w1', 'Termite Treatment', 'Green Valley School', '22 Whitefield Main Rd, Bengaluru 560066', 12.9698, 77.7500, d(0), '14:30:00', 'assigned'),
    job('j3', 'w1', 'Mosquito Treatment', 'Lakeview Villas', '7 Lake Road, HSR Layout, Bengaluru 560102', 12.9116, 77.6474, d(2), '09:00:00', 'assigned'),
    job('j4', 'w2', 'Rodent Control', 'Spice Garden Restaurant', '3 Church St, Bengaluru 560001', 12.9753, 77.6068, d(0), '11:00:00', 'in_progress', { started_at: at(0, 11, 5) }),
    job('j5', 'w1', 'General Pest Control', 'Orchid Offices', '88 Koramangala 5th Block, Bengaluru 560095', 12.9352, 77.6245, d(-1), '09:30:00', 'awaiting_review', { started_at: at(-1, 9, 40), completed_at: at(-1, 11, 10), outcome: 'completed', worker_remarks: 'Treated all 3 floors and the pantry.' }),
    job('j6', 'w1', 'Ant Treatment', 'Maple Homes', '19 Jayanagar 4th Block, Bengaluru 560011', 12.9250, 77.5938, d(-3), '10:00:00', 'completed', { started_at: at(-3, 10, 5), completed_at: at(-3, 11, 30), outcome: 'completed', reviewed_at: at(-3, 15, 0), supervisor_remarks: 'Good work.' }),
    job('j7', 'w3', 'Bed Bug Treatment', 'Hotel Palm', '5 Residency Rd, Bengaluru 560025', 12.9716, 77.6070, d(1), '13:00:00', 'assigned'),
    job('j10', 'w3', 'Ant Treatment', 'Palm Court Clinic', '40 Brigade Rd, Bengaluru 560025', 12.9719, 77.6075, d(-1), '08:00:00', 'assigned'),
    { ...job('j8', 'w1', 'Termite Treatment', 'Old Bungalow', '1 Cunningham Rd, Bengaluru 560052', 12.9893, 77.5937, d(-5), '10:00:00', 'cancelled', { cancelled_at: at(-6, 9, 0), cancel_reason: 'Customer postponed' }) },
    { ...job('j9', 's2w', 'Rodent Control', 'Other Team Site', 'Somewhere else', 12.9, 77.5, d(0), '09:00:00', 'assigned'), supervisor_id: 's2', worker_id: 'w9' },
  ]
  const customers = [
    { id: 'c1', supervisor_id: 's1', name: 'Sunrise Apartments', phone: '9845012345', address: 'Block B, 14 MG Road, Indiranagar, Bengaluru 560038', latitude: 12.9784, longitude: 77.6408, notes: 'Gate code 4821', active: true, created_at: nowISO() },
    { id: 'c2', supervisor_id: 's1', name: 'Green Valley School', phone: '9845099999', address: '22 Whitefield Main Rd, Bengaluru 560066', latitude: 12.9698, longitude: 77.75, notes: null, active: true, created_at: nowISO() },
    { id: 'c9', supervisor_id: 's2', name: 'Other Team Customer', phone: null, address: 'Elsewhere', latitude: null, longitude: null, notes: null, active: true, created_at: nowISO() },
  ]
  const service_reports = [
    { assignment_id: 'j6', worker_id: 'w1', chemicals: [{ name: 'Fipronil gel', quantity: 30, unit: 'g' }], areas_treated: 'Kitchen and pantry', findings: 'Light ant trail near the sink', recommendations: 'Keep food sealed', signer_name: 'Mrs Nair', signature_path: null, updated_at: nowISO() },
  ]
  const attendance = [
    { id: 'att1', worker_id: 'w1', work_date: d(-1), check_in_at: at(-1, 8, 55), check_in_lat: null, check_in_lng: null, check_out_at: at(-1, 17, 40), check_out_lat: null, check_out_lng: null },
  ]
  const photos: Row[] = []
  const objects: Record<string, string> = {}
  const addPhoto = (jobId: string, w: string, cat: 'BEFORE' | 'AFTER', n: number, when: string) => {
    for (let i = 0; i < n; i++) {
      const path = `${jobId}/${cat.toLowerCase()}/${sid()}.jpg`
      photos.push({ id: sid(), assignment_id: jobId, worker_id: w, file_path: path, category: cat, remarks: null, uploaded_at: when })
    }
  }
  addPhoto('j4', 'w2', 'BEFORE', 2, at(0, 11, 2))
  addPhoto('j5', 'w1', 'BEFORE', 2, at(-1, 9, 35)); addPhoto('j5', 'w1', 'AFTER', 3, at(-1, 11, 5))
  addPhoto('j6', 'w1', 'BEFORE', 2, at(-3, 10, 0)); addPhoto('j6', 'w1', 'AFTER', 2, at(-3, 11, 25))
  const upd = (a: string, actor: string | null, type: string, msg: string, when: string) => ({ id: sid(), assignment_id: a, actor_id: actor, event_type: type, message: msg, created_at: when })
  const job_updates = [
    ...assignments.map((a) => upd(a.id, a.supervisor_id, 'created', 'Assignment created', a.created_at)),
    upd('j5', 'w1', 'started', 'Job started', at(-1, 9, 40)), upd('j5', 'w1', 'completion_submitted', 'Treated all 3 floors and the pantry.', at(-1, 11, 10)),
    upd('j6', 'w1', 'started', 'Job started', at(-3, 10, 5)), upd('j6', 'w1', 'completion_submitted', 'Completion submitted', at(-3, 11, 30)), upd('j6', 's1', 'approved', 'Good work.', at(-3, 15, 0)),
    upd('j4', 'w2', 'started', 'Job started', at(0, 11, 5)),
  ]
  const notifications = [
    { id: sid(), user_id: 'w1', type: 'assigned', title: 'URGENT: new job assigned', body: 'Cockroach Treatment at Block B, 14 MG Road on today at 10:00 AM', assignment_id: 'j1', read: false, created_at: nowISO() },
  ]
  const passwords: Record<string, string> = {}
  profiles.forEach((p) => (passwords[p.employee_id.toLowerCase()] = 'demo1234'))
  return {
    profiles, supervisors: [{ profile_id: 's1', created_by: null }, { profile_id: 's2', created_by: null }],
    workers: [{ profile_id: 'w1', supervisor_id: 's1' }, { profile_id: 'w2', supervisor_id: 's1' }, { profile_id: 'w3', supervisor_id: 's1' }, { profile_id: 'w9', supervisor_id: 's2' }],
    assignments, job_updates, job_photos: photos, notifications, password_reset_requests: [], customers, service_reports, attendance, task_types: [], objects, passwords,
  }
}

store.db = seed()
;(window as any).__PEST__ = store
;(window as any).__PEST_COMMIT__ = commit
window.addEventListener('message', (e: MessageEvent) => {
  const d = e.data as { pest?: string; db?: MockDB } | null
  if (!d || d.pest !== 'sync' || !d.db) return
  const known = new Set(store.db.notifications.map((n) => n.id))
  store.db = d.db
  for (const n of d.db.notifications) if (!known.has(n.id)) store.listeners.forEach((l) => l(n))
})

/* ---------- session + RLS emulation ---------- */
let session: { user: { id: string } } | null = null
const authListeners: ((ev: string) => void)[] = []
const me = () => (session ? DB().profiles.find((p) => p.id === session!.user.id && p.active) ?? null : null)
const ERR = (message: string) => ({ message })

function canSee(table: string, r: Row): boolean {
  const m = me()
  if (!m) return false
  const db = DB()
  switch (table) {
    case 'profiles': {
      if (r.id === m.id) return true
      if (db.workers.some((w) => w.profile_id === r.id && w.supervisor_id === m.id)) return true
      if (db.workers.some((w) => w.profile_id === m.id && w.supervisor_id === r.id)) return true
      return db.assignments.some((a) => a.supervisor_id === r.id && a.worker_id === m.id)
    }
    case 'supervisors': return r.profile_id === m.id
    case 'workers': return r.profile_id === m.id || r.supervisor_id === m.id
    case 'assignments': return r.worker_id === m.id || r.supervisor_id === m.id
    case 'job_photos': case 'job_updates': return db.assignments.some((a) => a.id === r.assignment_id && (a.worker_id === m.id || a.supervisor_id === m.id))
    case 'notifications': return r.user_id === m.id
    case 'customers': return r.supervisor_id === m.id
    case 'service_reports': return db.assignments.some((a) => a.id === r.assignment_id && (a.worker_id === m.id || a.supervisor_id === m.id))
    case 'attendance': return r.worker_id === m.id || db.workers.some((w) => w.profile_id === r.worker_id && w.supervisor_id === m.id)
    default: return false
  }
}

const EMBEDS: Record<string, { col: string; table: string }> = {
  assignments_worker_fkey: { col: 'worker_id', table: 'profiles' },
  assignments_supervisor_fkey: { col: 'supervisor_id', table: 'profiles' },
  job_photos_worker_fkey: { col: 'worker_id', table: 'profiles' },
  job_updates_actor_fkey: { col: 'actor_id', table: 'profiles' },
  workers_profile_id_fkey: { col: 'profile_id', table: 'profiles' },
}

class Query implements PromiseLike<any> {
  private filters: ((r: Row) => boolean)[] = []
  private orders: { col: string; asc: boolean }[] = []
  private lim = Infinity
  private mode: 'select' | 'insert' | 'update' = 'select'
  private payload: Row = {}
  private selectStr = '*'
  private single: 'none' | 'maybe' = 'none'
  constructor(private table: string) {}

  select(s = '*') { this.selectStr = s; return this }
  insert(p: Row) { this.mode = 'insert'; this.payload = p; return this }
  update(p: Row) { this.mode = 'update'; this.payload = p; return this }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this }
  in(c: string, v: any[]) { this.filters.push((r) => v.includes(r[c])); return this }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this }
  lte(c: string, v: any) { this.filters.push((r) => r[c] <= v); return this }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push({ col: c, asc: o?.ascending !== false }); return this }
  limit(n: number) { this.lim = n; return this }
  maybeSingle() { this.single = 'maybe'; return this }
  then<T1 = any, T2 = never>(res?: ((v: any) => T1 | PromiseLike<T1>) | null, rej?: ((e: any) => T2 | PromiseLike<T2>) | null) {
    return new Promise<any>((r) => setTimeout(() => r(this.run()), 15)).then(res, rej)
  }

  private shape(row: Row): Row {
    const out: Row = { ...row }
    for (const m of this.selectStr.matchAll(/(\w+):(\w+)!(\w+)\(([^)]*)\)/g)) {
      const [, alias, , fk, cols] = m
      const e = EMBEDS[fk]
      const target = DB().profiles.find((p) => p.id === row[e.col])
      if (target && canSee('profiles', target)) {
        const o: Row = {}
        cols.split(',').map((c) => c.trim()).forEach((c) => (o[c] = target[c]))
        out[alias] = o
      } else out[alias] = null
    }
    return out
  }

  private run(): any {
    const db = DB() as any
    const rows: Row[] = db[this.table]
    const m = me()
    if (!m) return { data: null, error: ERR('permission denied (not signed in)') }

    if (this.mode === 'insert') {
      if (this.table !== 'job_photos') return { data: null, error: ERR(`permission denied for table ${this.table}`) }
      const p = this.payload
      const a = db.assignments.find((x: Row) => x.id === p.assignment_id && x.worker_id === m.id)
      const okStatus = a && p.category === 'AFTER' && a.status === 'in_progress'
      if (p.worker_id !== m.id || m.role !== 'worker' || !okStatus) return { data: null, error: ERR('new row violates row-level security policy for table "job_photos"') }
      if (!String(p.file_path).startsWith(p.assignment_id + '/')) return { data: null, error: ERR('new row violates check constraint "job_photos_path_chk"') }
      rows.push({ id: uid(), remarks: null, ...p, uploaded_at: nowISO() })
      commit()
      return { data: null, error: null }
    }

    if (this.mode === 'update') {
      if (this.table !== 'notifications') return { data: null, error: ERR(`permission denied for table ${this.table}`) }
      if (Object.keys(this.payload).some((k) => k !== 'read')) return { data: null, error: ERR('permission denied for table notifications') }
      rows.filter((r) => canSee('notifications', r) && this.filters.every((f) => f(r))).forEach((r) => Object.assign(r, this.payload))
      commit()
      return { data: null, error: null }
    }

    let out = rows.filter((r) => canSee(this.table, r) && this.filters.every((f) => f(r)))
    for (const o of [...this.orders].reverse()) out = [...out].sort((a, b) => (a[o.col] < b[o.col] ? -1 : a[o.col] > b[o.col] ? 1 : 0) * (o.asc ? 1 : -1))
    // stable multi-key sort: re-sort by first key last so earlier keys dominate
    if (this.orders.length > 1) out = [...out].sort((a, b) => { for (const o of this.orders) { const c = a[o.col] < b[o.col] ? -1 : a[o.col] > b[o.col] ? 1 : 0; if (c) return c * (o.asc ? 1 : -1) } return 0 })
    out = out.slice(0, this.lim).map((r) => this.shape(r))
    if (this.single === 'maybe') return { data: out[0] ?? null, error: null }
    return { data: out, error: null }
  }
}

/* ---------- RPCs (mirror supabase/schema.sql) ---------- */
function notify(user: string, type: string, title: string, body: string | null, assignment: string | null) {
  const n = { id: uid(), user_id: user, type, title, body, assignment_id: assignment, read: false, created_at: nowISO() }
  DB().notifications.unshift(n)
  store.listeners.forEach((l) => l(n))
}
const logUpdate = (a: string, type: string, message: string | null) => DB().job_updates.push({ id: uid(), assignment_id: a, actor_id: session?.user.id ?? null, event_type: type, message, created_at: nowISO() })
const fmtT = (t: string) => { const [h, mi] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(mi)} ${h >= 12 ? 'PM' : 'AM'}` }
const trim = (s: any) => String(s ?? '').trim()

function rpcImpl(fn: string, a: Row): any {
  const db = DB()
  const m = me()
  const fail = (s: string): never => { throw new Error(s) }
  const mine = (id: string, who: 'supervisor_id' | 'worker_id') => db.assignments.find((x) => x.id === id && x[who] === m?.id) ?? fail('Assignment not found')

  if (fn === 'request_password_reset') {
    const id = trim(a.p_employee_id).slice(0, 64)
    if (id && db.profiles.some((p) => p.employee_id.toLowerCase() === id.toLowerCase()) && !db.password_reset_requests.some((r) => r.employee_id.toLowerCase() === id.toLowerCase() && !r.handled))
      db.password_reset_requests.push({ id: uid(), employee_id: id, handled: false, created_at: nowISO() })
    return null
  }
  if (!m) fail('permission denied')
  const isMain = () => m.role === 'supervisor' && db.supervisors.some((x) => x.profile_id === m.id && x.created_by == null)
  if (fn === 'is_main_supervisor') return isMain()
  if (fn === 'list_added_supervisors') {
    if (!isMain()) return []
    return db.supervisors.filter((x) => x.created_by === m.id).map((x) => {
      const p = db.profiles.find((y) => y.id === x.profile_id)!
      return {
        profile_id: p.id, employee_id: p.employee_id, full_name: p.full_name, phone: p.phone ?? null, active: p.active,
        worker_count: db.workers.filter((w) => w.supervisor_id === p.id && db.profiles.find((y) => y.id === w.profile_id)?.active).length,
        open_jobs: db.assignments.filter((j) => j.supervisor_id === p.id && ['assigned', 'on_the_way', 'in_progress'].includes(j.status)).length,
      }
    })
  }
  const M = m as Row

  if (fn === 'get_task_types' || fn === 'add_task_type' || fn === 'remove_task_type') {
    if (M.role !== 'supervisor') fail('Only supervisors can manage task types')
    const mine = () => db.task_types.filter((t: Row) => t.supervisor_id === M.id)
    if (!mine().length) ['General Pest Control', 'Cockroach Treatment', 'Termite Treatment', 'Rodent Control', 'Mosquito Treatment', 'Bed Bug Treatment', 'Ant Treatment'].forEach((n, i) => db.task_types.push({ supervisor_id: M.id, name: n, n: i }))
    if (fn === 'get_task_types') return mine().map((t: Row) => t.name) as unknown as string
    const name = String(a.p_name ?? '').trim().replace(/\s+/g, ' ')
    if (fn === 'add_task_type') {
      if (name.length < 2 || name.length > 40) fail('Task type must be 2 to 40 characters')
      if (/^other(:|$)/i.test(name)) fail('"Other" is built in. Choose it in the list and describe the task.')
      if (mine().some((t: Row) => t.name.toLowerCase() === name.toLowerCase())) fail(`${name} is already in the list`)
      db.task_types.push({ supervisor_id: M.id, name, n: 99 })
      return null
    }
    const i = db.task_types.findIndex((t: Row) => t.supervisor_id === M.id && t.name.toLowerCase() === name.toLowerCase())
    if (i < 0) fail('Task type not found')
    db.task_types.splice(i, 1)
    return null
  }

  if (fn === 'save_customer' || fn === 'set_customer_active') {
    if (M.role !== 'supervisor') fail('Only supervisors can manage customers')
    if (fn === 'set_customer_active') {
      const c = db.customers.find((x) => x.id === a.p_id && x.supervisor_id === M.id) ?? fail('Customer not found')
      c.active = !!a.p_active
      return null
    }
    if (!trim(a.p_name)) fail('Customer name is required')
    const f = { name: trim(a.p_name), phone: trim(a.p_phone) || null, address: trim(a.p_address) || null, latitude: a.p_lat ?? null, longitude: a.p_lng ?? null, notes: trim(a.p_notes) || null }
    if (!a.p_id) { const id = uid(); db.customers.push({ id, supervisor_id: M.id, active: true, created_at: nowISO(), ...f }); return id }
    Object.assign(db.customers.find((x) => x.id === a.p_id && x.supervisor_id === M.id) ?? fail('Customer not found'), f)
    return a.p_id
  }

  if (fn === 'create_assignment' || fn === 'edit_assignment') {
    if (M.role !== 'supervisor') fail(fn === 'create_assignment' ? 'Only supervisors can assign tasks' : 'Only supervisors can edit assignments')
    const edit = fn === 'edit_assignment'
    const existing = edit ? (mine(a.p_id, 'supervisor_id') as Row) : null
    if (existing && !['assigned', 'on_the_way'].includes(existing.status)) fail('This assignment can no longer be edited because work has started or finished')
    if (!edit) {
      const w = db.workers.find((x) => x.profile_id === a.p_worker && x.supervisor_id === M.id)
      const p = db.profiles.find((x) => x.id === a.p_worker)
      if (!w || !p?.active) fail('You are not authorized to assign work to this worker')
    }
    if (!trim(a.p_task_type) || !trim(a.p_address)) fail('Task type and work address are required')
    { const tt = trim(a.p_task_type).toLowerCase(); if (tt === 'other' || (tt.startsWith('other:') && trim(tt.slice(6)).length < 2)) fail('Describe the task when you choose Other') }
    if ((a.p_lat == null) !== (a.p_lng == null)) fail('The map location is incomplete')
    if (!a.p_date || !a.p_time) fail('Assignment date and reporting time are required')
    if (Math.abs(a.p_lat) > 90 || Math.abs(a.p_lng) > 180) fail('new row violates check constraint')
    if (!['normal', 'urgent'].includes(a.p_priority || 'normal')) fail('Invalid priority')
    let cname = trim(a.p_customer) || null
    let cphone = trim(a.p_customer_phone) || null
    if (a.p_customer_id) {
      const c = db.customers.find((x) => x.id === a.p_customer_id && x.supervisor_id === M.id) ?? fail('Customer not found')
      if (!edit) { cname = c.name; cphone = cphone ?? c.phone }
    }
    const time = String(a.p_time).length === 5 ? a.p_time + ':00' : a.p_time
    const fields = { task_type: trim(a.p_task_type), customer_id: a.p_customer_id || null, customer_name: cname, customer_phone: cphone, address: trim(a.p_address), latitude: a.p_lat, longitude: a.p_lng, assignment_date: a.p_date, reporting_time: time, instructions: trim(a.p_instructions) || null, priority: a.p_priority || 'normal' }
    if (!edit) {
      const repeat = a.p_repeat || 'none'
      if (!['none', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(repeat)) fail('Invalid repeat option')
      let n = 1
      if (repeat !== 'none') { n = a.p_repeat_count; if (!n || n < 2 || n > 12) fail('A repeating job needs between 2 and 12 visits') }
      const series = repeat === 'none' ? null : uid()
      let first = ''
      for (let i = 0; i < n; i++) {
        const d0 = new Date(a.p_date + 'T00:00:00')
        if (repeat === 'weekly') d0.setDate(d0.getDate() + 7 * i)
        else if (repeat === 'monthly') d0.setMonth(d0.getMonth() + i)
        else if (repeat === 'quarterly') d0.setMonth(d0.getMonth() + 3 * i)
        else if (repeat === 'yearly') d0.setFullYear(d0.getFullYear() + i)
        const id = uid()
        if (i === 0) first = id
        db.assignments.push({ id, supervisor_id: M.id, worker_id: a.p_worker, status: 'assigned', started_at: null, completed_at: null, outcome: null, worker_remarks: null, supervisor_remarks: null, reviewed_at: null, flagged_for_admin: false, more_photos_requested: false, cancelled_at: null, cancel_reason: null, start_latitude: null, start_longitude: null, end_latitude: null, end_longitude: null, created_at: nowISO(), ...fields, assignment_date: isoDate(d0), series_id: series, series_no: series ? i + 1 : null, series_total: series ? n : null })
        logUpdate(id, 'created', series ? `Assignment created (visit ${i + 1} of ${n})` : 'Assignment created')
      }
      notify(a.p_worker, 'assigned', fields.priority === 'urgent' ? 'URGENT: new job assigned' : 'New job assigned', `${fields.task_type} at ${fields.address} on ${a.p_date} at ${fmtT(time)}${n > 1 ? ` (+${n - 1} repeat visits)` : ''}`, first)
      return first
    }
    const ex = existing as Row
    const loc = ex.address !== fields.address || ex.latitude !== fields.latitude || ex.longitude !== fields.longitude
    const when = ex.assignment_date !== fields.assignment_date || ex.reporting_time !== fields.reporting_time
    logUpdate(ex.id, 'edited', 'Assignment edited')
    Object.assign(ex, fields)
    if (loc) notify(ex.worker_id, 'location_changed', 'Job location changed', 'New location: ' + fields.address, ex.id)
    if (when) notify(ex.worker_id, 'time_changed', 'Reporting time changed', `Now ${a.p_date} at ${fmtT(time)}`, ex.id)
    if (!loc && !when) notify(ex.worker_id, 'updated', 'Job details updated', fields.task_type + ' – details were updated', ex.id)
    return null
  }

  if (fn === 'cancel_assignment') {
    if (M.role !== 'supervisor') fail('Only supervisors can cancel assignments')
    const x = mine(a.p_id, 'supervisor_id') as Row
    if (['completed', 'cancelled', 'awaiting_review'].includes(x.status)) fail('This assignment can no longer be cancelled')
    const reason = trim(a.p_reason) || null
    const targets = db.assignments.filter((r) => r.id === x.id || (a.p_series && x.series_id && r.series_id === x.series_id && r.supervisor_id === M.id && ['assigned', 'on_the_way'].includes(r.status) && (r.assignment_date + r.reporting_time) > (x.assignment_date + x.reporting_time)))
    for (const r of targets) {
      Object.assign(r, { status: 'cancelled', cancelled_at: nowISO(), cancel_reason: reason })
      logUpdate(r.id, 'cancelled', reason || 'Assignment cancelled')
      notify(r.worker_id, 'cancelled', 'Job cancelled', `${r.task_type} at ${r.address} on ${r.assignment_date} was cancelled`, r.id)
    }
    return null
  }

  if (fn === 'supervisor_review_job') {
    if (M.role !== 'supervisor') fail('Only supervisors can review jobs')
    const x = mine(a.p_id, 'supervisor_id') as Row
    const rem = trim(a.p_remarks) || null
    if (x.status === 'cancelled') fail('This assignment was cancelled')
    switch (a.p_action) {
      case 'approve':
        if (x.status !== 'awaiting_review') fail('Only jobs awaiting review can be approved')
        Object.assign(x, { status: 'completed', reviewed_at: nowISO(), supervisor_remarks: rem ?? x.supervisor_remarks })
        logUpdate(x.id, 'approved', rem ?? 'Completion approved'); notify(x.worker_id, 'approved', 'Job approved', `${x.task_type} at ${x.address} was approved`, x.id); break
      case 'request_photos':
        if (x.status !== 'awaiting_review') fail('Additional photos can only be requested while a job is awaiting review')
        if (!rem) fail('Add a remark explaining which photos are needed')
        Object.assign(x, { status: 'in_progress', more_photos_requested: true, completed_at: null, supervisor_remarks: rem })
        logUpdate(x.id, 'more_photos_requested', rem); notify(x.worker_id, 'more_photos', 'More photos requested', rem, x.id); break
      case 'flag':
        if (!rem) fail('Add a remark describing the issue for the administrator')
        Object.assign(x, { flagged_for_admin: true, supervisor_remarks: rem, status: ['awaiting_review', 'in_progress'].includes(x.status) ? 'issue_reported' : x.status })
        logUpdate(x.id, 'flagged', rem); break
      case 'remark':
        if (!rem) fail('Write a remark first')
        x.supervisor_remarks = rem; logUpdate(x.id, 'remark', rem); break
      case 'reopen':
        if (x.status !== 'issue_reported') fail('Only jobs with a reported issue can be re-opened')
        Object.assign(x, { status: x.started_at ? 'in_progress' : 'assigned', outcome: null, supervisor_remarks: rem ?? x.supervisor_remarks })
        logUpdate(x.id, 'reopened', rem ?? 'Job re-opened'); notify(x.worker_id, 'reopened', 'Job re-opened', rem ?? `${x.task_type} at ${x.address}`, x.id); break
      default: fail('Unknown action')
    }
    return null
  }

  // worker functions
  if (M.role !== 'worker') fail('Only workers can do this')
  if (fn === 'worker_check_in' || fn === 'worker_check_out') {
    const today = isoDate(new Date())
    const day = (a.p_date as string) ?? ''
    if (!day || Math.abs((new Date(day).getTime() - new Date(today).getTime()) / 86400000) > 1) fail('Invalid date')
    const row = db.attendance.find((r) => r.worker_id === M.id && r.work_date === day)
    if (fn === 'worker_check_in') {
      if (row) fail('You have already checked in today')
      db.attendance.push({ id: uid(), worker_id: M.id, work_date: day, check_in_at: nowISO(), check_in_lat: a.p_lat ?? null, check_in_lng: a.p_lng ?? null, check_out_at: null, check_out_lat: null, check_out_lng: null })
    } else {
      if (!row) fail('Check in first')
      if (row.check_out_at) fail('You have already checked out')
      if (db.assignments.some((j) => j.worker_id === M.id && j.status === 'in_progress')) fail('Complete or report the job in progress before checking out')
      Object.assign(row, { check_out_at: nowISO(), check_out_lat: a.p_lat ?? null, check_out_lng: a.p_lng ?? null })
    }
    return null
  }
  const x = mine(a.p_id, 'worker_id') as Row
  if (fn === 'worker_save_service_report') {
    if (x.status !== 'in_progress') fail('The service report can only be filled in while the job is in progress')
    if (!trim(a.p_areas)) fail('Enter the areas treated')
    const chems = a.p_chemicals ?? []
    if (!Array.isArray(chems)) fail('Chemicals must be a list')
    for (const c of chems) {
      if (!trim(c.name)) fail('Every chemical needs a name')
      if (!(Number(c.quantity) > 0)) fail('Every chemical needs a quantity greater than zero')
    }
    const sig = trim(a.p_signature_path) || null
    if (sig && !sig.startsWith(x.id + '/')) fail('Invalid signature file')
    const prev = db.service_reports.find((r) => r.assignment_id === x.id)
    const row = { assignment_id: x.id, worker_id: M.id, chemicals: chems, areas_treated: trim(a.p_areas), findings: trim(a.p_findings) || null, recommendations: trim(a.p_recommendations) || null, signer_name: trim(a.p_signer) || null, signature_path: sig ?? prev?.signature_path ?? null, updated_at: nowISO() }
    if (prev) Object.assign(prev, row); else db.service_reports.push(row)
    logUpdate(x.id, 'service_report', 'Service report saved' + (sig ? ' with customer signature' : ''))
    return null
  }
  const hasPhoto = (cat: string) => db.job_photos.some((p) => p.assignment_id === x.id && p.category === cat)
  if (fn === 'worker_on_the_way') {
    if (x.status !== 'assigned') fail('Status can only be set to On the Way for newly assigned jobs')
    x.status = 'on_the_way'; logUpdate(x.id, 'on_the_way', 'Worker is on the way'); return null
  }
  if (fn === 'worker_photos_submitted') {
    if (a.p_category !== 'AFTER') fail('Only after-work photos are used')
    logUpdate(x.id, 'photos_' + String(a.p_category).toLowerCase(), `${a.p_count} photo(s) submitted`)
    notify(x.supervisor_id, 'photos_' + String(a.p_category).toLowerCase(), 'After-work photos submitted', `${M.full_name} submitted ${a.p_count} photo(s) for ${x.task_type} at ${x.address}`, x.id)
    return null
  }
  if (fn === 'worker_start_job') {
    if (!['assigned', 'on_the_way'].includes(x.status)) fail(`This job cannot be started (status: ${x.status})`)
    Object.assign(x, { status: 'in_progress', started_at: nowISO(), start_latitude: a.p_lat ?? null, start_longitude: a.p_lng ?? null })
    logUpdate(x.id, 'started', 'Job started'); notify(x.supervisor_id, 'job_started', 'Job started', `${M.full_name} started ${x.task_type} at ${x.address}`, x.id); return null
  }
  if (fn === 'worker_complete_job') {
    const rem = trim(a.p_remarks) || null
    if (a.p_outcome === 'completed') {
      if (x.status !== 'in_progress') fail('Start the job before completing it')
      if (!hasPhoto('AFTER')) fail('Submit at least one after-work photo before completing the job')
      if (!db.service_reports.some((r) => r.assignment_id === x.id)) fail('Fill in the service report (areas treated and chemicals used) before completing the job')
      Object.assign(x, { status: 'awaiting_review', outcome: 'completed', completed_at: nowISO(), end_latitude: a.p_lat ?? null, end_longitude: a.p_lng ?? null, worker_remarks: rem, more_photos_requested: false })
      logUpdate(x.id, 'completion_submitted', rem ?? 'Completion submitted'); notify(x.supervisor_id, 'job_completed', 'Job completed – review needed', `${M.full_name} completed ${x.task_type} at ${x.address}`, x.id)
    } else {
      if (!['assigned', 'on_the_way', 'in_progress'].includes(x.status)) fail('An issue cannot be reported for this job')
      if (!rem) fail('Please explain the problem so your supervisor can help')
      Object.assign(x, { status: 'issue_reported', outcome: a.p_outcome, worker_remarks: rem })
      logUpdate(x.id, 'issue_reported', `${a.p_outcome}: ${rem}`); notify(x.supervisor_id, 'issue_reported', 'Issue reported', `${M.full_name} reported an issue at ${x.address}: ${rem}`, x.id)
    }
    return null
  }
  return fail('Unknown function ' + fn)
}

/* ---------- placeholder image for seeded photos ---------- */
function placeholder(path: string): string {
  const after = path.includes('/after/')
  const seed = path.length * 37 + path.charCodeAt(2)
  const hue = after ? 150 : 28
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='480'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue + (seed % 30)},45%,${after ? 82 : 72}%)'/><stop offset='1' stop-color='hsl(${hue + 20},35%,${after ? 62 : 48}%)'/></linearGradient></defs><rect width='640' height='480' fill='url(#g)'/><text x='320' y='235' font-family='sans-serif' font-size='34' font-weight='700' text-anchor='middle' fill='white'>${after ? 'AFTER' : 'BEFORE'} (sample)</text><text x='320' y='275' font-family='sans-serif' font-size='18' text-anchor='middle' fill='white' opacity='.85'>placeholder photo</text></svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

/* ---------- the client ---------- */
export function createClient(_url: string, _key: string) {
  return {
    auth: {
      async getSession() {
        return { data: { session: session ? { user: session.user, access_token: 'mock-token' } : null }, error: null }
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        await new Promise((r) => setTimeout(r, 200))
        const id = email.split('@')[0]
        const prof = DB().profiles.find((p) => p.employee_id.toLowerCase() === id)
        if (!prof || DB().passwords[id] !== password) return { data: { user: null, session: null }, error: ERR('Invalid login credentials') }
        if (!prof.active) return { data: { user: null, session: null }, error: ERR('User is banned') }
        session = { user: { id: prof.id } }
        return { data: { user: { id: prof.id }, session: { user: { id: prof.id }, access_token: 'mock-token' } }, error: null }
      },
      async signOut() {
        session = null
        authListeners.forEach((l) => l('SIGNED_OUT'))
        return { error: null }
      },
      onAuthStateChange(cb: (ev: string) => void) {
        authListeners.push(cb)
        return { data: { subscription: { unsubscribe: () => authListeners.splice(authListeners.indexOf(cb), 1) } } }
      },
      async updateUser({ password }: { password: string }) {
        const m = me()
        if (!m) return { error: ERR('Not signed in') }
        DB().passwords[m.employee_id.toLowerCase()] = password
        commit()
        return { error: null }
      },
    },
    functions: {
      // Mirrors supabase/functions/create-worker (same rules; the real logic is unit-tested in test/fn).
      async invoke(name: string, opts: { body: Row }) {
        await new Promise((r) => setTimeout(r, 120))
        const fail = (status: number, error: string) => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => ({ error }) } } })
        if (name === 'manage-supervisor') {
          // Mirrors supabase/functions/manage-supervisor (the real logic is unit-tested in test/fn).
          const c = me()
          if (!c) return fail(401, 'Please sign in again.')
          const crow = DB().supervisors.find((x) => x.profile_id === c.id)
          if (c.role !== 'supervisor' || !crow) return fail(403, 'Only supervisors can manage supervisor accounts.')
          if (crow.created_by != null) return fail(403, 'Only a main supervisor account can manage supervisor accounts.')
          const b = opts.body as { action: string; supervisor_id?: string; employee_id?: string; full_name?: string; phone?: string; password?: string }
          if (!['create', 'reset_password', 'deactivate', 'reactivate'].includes(b.action)) return fail(400, 'Invalid request.')
          if (['create', 'reset_password'].includes(b.action) && String(b.password ?? '').length < 8) return fail(400, 'Password must be 8 to 72 characters.')
          if (b.action === 'create') {
            const id = String(b.employee_id ?? '').trim()
            if (!/^[A-Za-z0-9._-]{2,32}$/.test(id)) return fail(400, 'Employee ID may only contain letters, numbers, dot, dash and underscore (2-32 characters).')
            if (String(b.full_name ?? '').trim().length < 2) return fail(400, "Enter the supervisor's full name.")
            if (DB().profiles.some((p) => p.employee_id.toLowerCase() === id.toLowerCase())) return fail(409, `Employee ID ${id} is already in use.`)
            const pid = 'u' + Math.random().toString(36).slice(2, 8)
            DB().profiles.push({ id: pid, employee_id: id, full_name: String(b.full_name).trim().replace(/\s+/g, ' '), phone: b.phone?.trim() || null, role: 'supervisor', active: true })
            DB().supervisors.push({ profile_id: pid, created_by: c.id })
            DB().passwords[id.toLowerCase()] = b.password!
            commit()
            return { data: { ok: true, action: 'create', employee_id: id, full_name: String(b.full_name).trim() }, error: null }
          }
          const trow = DB().supervisors.find((x) => x.profile_id === b.supervisor_id && x.created_by === c.id)
          const tp = trow ? DB().profiles.find((p) => p.id === trow.profile_id) : null
          if (!tp) return fail(403, 'You can only manage supervisors that you added.')
          if (b.action === 'reset_password') DB().passwords[tp.employee_id.toLowerCase()] = b.password!
          else if (b.action === 'deactivate') {
            if (!tp.active) return fail(409, 'This supervisor is already deactivated.')
            if (DB().workers.some((w) => w.supervisor_id === tp.id && DB().profiles.find((y) => y.id === w.profile_id)?.active)) return fail(409, 'This supervisor still has active workers. Deactivate those workers first.')
            if (DB().assignments.some((j) => j.supervisor_id === tp.id && ['assigned', 'on_the_way', 'in_progress'].includes(j.status))) return fail(409, 'This supervisor still has open jobs. Cancel or finish them first, then deactivate.')
            tp.active = false
          } else {
            if (tp.active) return fail(409, 'This supervisor is already active.')
            tp.active = true
          }
          commit()
          return { data: { ok: true, action: b.action, employee_id: tp.employee_id }, error: null }
        }
        if (name === 'manage-worker') {
          // Mirrors supabase/functions/manage-worker (the real logic is unit-tested in test/fn).
          const sm = me()
          if (!sm) return fail(401, 'Please sign in again.')
          if (sm.role !== 'supervisor') return fail(403, 'Only supervisors can manage workers.')
          const mb = opts.body as { worker_id: string; action: string; password?: string }
          const link = DB().workers.find((w) => w.profile_id === mb.worker_id && w.supervisor_id === sm.id)
          const target = link ? DB().profiles.find((p) => p.id === mb.worker_id) : null
          if (!target) return fail(403, 'This worker is not on your team.')
          if (mb.action === 'reset_password') {
            if (String(mb.password ?? '').length < 8) return fail(400, 'Password must be 8 to 72 characters.')
            DB().passwords[target.employee_id.toLowerCase()] = mb.password!
          } else if (mb.action === 'deactivate') {
            if (!target.active) return fail(409, 'This worker is already deactivated.')
            if (DB().assignments.some((a) => a.worker_id === target.id && ['assigned', 'on_the_way', 'in_progress'].includes(a.status))) return fail(409, 'This worker still has open jobs. Cancel or finish them first, then deactivate.')
            target.active = false
          } else if (mb.action === 'reactivate') {
            if (target.active) return fail(409, 'This worker is already active.')
            target.active = true
          } else return fail(400, 'Invalid request.')
          commit()
          return { data: { ok: true, action: mb.action, employee_id: target.employee_id }, error: null }
        }
        if (name !== 'create-worker') return fail(404, 'Function not found')
        const m = me()
        if (!m) return fail(401, 'Please sign in again.')
        if (m.role !== 'supervisor') return fail(403, 'Only supervisors can add workers.')
        const b = opts.body as { employee_id: string; full_name: string; phone: string; password: string }
        const id = String(b.employee_id ?? '').trim()
        if (!/^[A-Za-z0-9._-]{2,32}$/.test(id)) return fail(400, 'Employee ID may only contain letters, numbers, dot, dash and underscore (2-32 characters).')
        if (String(b.full_name ?? '').trim().length < 2) return fail(400, "Enter the worker's full name.")
        if (String(b.password ?? '').length < 8) return fail(400, 'Password must be 8 to 72 characters.')
        if (DB().profiles.some((p) => p.employee_id.toLowerCase() === id.toLowerCase())) return fail(409, `Employee ID ${id} is already in use.`)
        const pid = 'u' + Math.random().toString(36).slice(2, 8)
        DB().profiles.push({ id: pid, employee_id: id, full_name: b.full_name.trim().replace(/\s+/g, ' '), phone: b.phone?.trim() || null, role: 'worker', active: true })
        DB().workers.push({ profile_id: pid, supervisor_id: m.id })
        DB().passwords[id.toLowerCase()] = b.password
        commit()
        return { data: { ok: true, employee_id: id, full_name: b.full_name.trim() }, error: null }
      },
    },
    from: (t: string) => new Query(t),
    async rpc(fn: string, args: Row) {
      await new Promise((r) => setTimeout(r, 20))
      try {
        const data = rpcImpl(fn, args)
        commit()
        return { data, error: null }
      } catch (e) {
        return { data: null, error: ERR((e as Error).message) }
      }
    },
    storage: {
      from: () => ({
        async createSignedUrls(paths: string[]) {
          const objs = DB().objects
          return { data: paths.map((p) => ({ path: p, signedUrl: objs[p] ?? placeholder(p), error: null })), error: null }
        },
      }),
    },
    channel(name: string) {
      const subs: { filter: string; cb: (p: { new: Row }) => void }[] = []
      const listener = (n: Row) => subs.forEach((s) => { if (s.filter === `user_id=eq.${n.user_id}`) s.cb({ new: n }) })
      const ch = {
        name,
        on(_t: string, cfg: { filter: string }, cb: (p: { new: Row }) => void) { subs.push({ filter: cfg.filter, cb }); return ch },
        subscribe() { store.listeners.push(listener); return ch },
        _off() { const i = store.listeners.indexOf(listener); if (i >= 0) store.listeners.splice(i, 1) },
      }
      return ch
    },
    async removeChannel(ch: { _off: () => void }) { ch._off() },
  }
}
