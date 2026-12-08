import { supabase } from './supabase'
import type { AttendanceRow, Assignment, Chemical, Customer, JobPhoto, JobStatus, JobUpdate, RepeatOption, ServiceReport, WorkerRow } from './types'

// Typed as plain string on purpose (the client is untyped, so results are cast below).
const ASSIGNMENT_SELECT: string =
  '*, worker:profiles!assignments_worker_fkey(id,full_name,employee_id,phone), supervisor:profiles!assignments_supervisor_fkey(id,full_name,employee_id)'

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

export interface AssignmentFilter {
  from?: string
  to?: string
  workerId?: string
  statuses?: JobStatus[]
  limit?: number
  newestFirst?: boolean
}

export async function listAssignments(f: AssignmentFilter = {}): Promise<Assignment[]> {
  let q = supabase.from('assignments').select(ASSIGNMENT_SELECT)
  if (f.from) q = q.gte('assignment_date', f.from)
  if (f.to) q = q.lte('assignment_date', f.to)
  if (f.workerId) q = q.eq('worker_id', f.workerId)
  if (f.statuses && f.statuses.length) q = q.in('status', f.statuses)
  const { data, error } = await q
    .order('assignment_date', { ascending: !f.newestFirst })
    .order('reporting_time', { ascending: !f.newestFirst })
    .limit(f.limit ?? 500)
  fail(error)
  return (data ?? []) as unknown as Assignment[]
}

export async function getAssignment(id: string): Promise<Assignment> {
  const { data, error } = await supabase.from('assignments').select(ASSIGNMENT_SELECT).eq('id', id).maybeSingle()
  fail(error)
  if (!data) throw new Error('Assignment not found or you do not have access to it.')
  return data as unknown as Assignment
}

export async function listPhotos(assignmentId: string): Promise<JobPhoto[]> {
  const { data, error } = await supabase
    .from('job_photos')
    .select('*, worker:profiles!job_photos_worker_fkey(full_name)')
    .eq('assignment_id', assignmentId)
    .order('uploaded_at', { ascending: true })
  fail(error)
  return (data ?? []) as unknown as JobPhoto[]
}

export async function listUpdates(assignmentId: string): Promise<JobUpdate[]> {
  const { data, error } = await supabase
    .from('job_updates')
    .select('*, actor:profiles!job_updates_actor_fkey(full_name)')
    .eq('assignment_id', assignmentId)
    .order('created_at', { ascending: true })
  fail(error)
  return (data ?? []) as unknown as JobUpdate[]
}

/** Workers the signed-in supervisor is authorised to manage (enforced by RLS too). */
export async function listMyWorkers(): Promise<WorkerRow[]> {
  const { data, error } = await supabase
    .from('workers')
    .select('profile_id, supervisor_id, profile:profiles!workers_profile_id_fkey(id,full_name,employee_id,phone,active)')
  fail(error)
  const rows = (data ?? []) as unknown as WorkerRow[]
  return rows.sort((a, b) => a.profile.full_name.localeCompare(b.profile.full_name))
}

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage.from('job-photos').createSignedUrls(paths, 60 * 60)
  fail(error)
  const out: Record<string, string> = {}
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) out[row.path] = row.signedUrl
  }
  return out
}

export async function rpc(fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(fn, args)
  fail(error)
}

export interface AssignmentInput {
  worker: string
  taskType: string
  customerId: string | null
  customer: string
  customerPhone: string
  address: string
  lat: number | null
  lng: number | null
  date: string
  time: string
  instructions: string
  priority: 'normal' | 'urgent'
  repeat?: RepeatOption
  repeatCount?: number
}

export async function createAssignment(i: AssignmentInput): Promise<void> {
  await rpc('create_assignment', {
    p_worker: i.worker,
    p_task_type: i.taskType,
    p_customer_id: i.customerId,
    p_customer: i.customer,
    p_customer_phone: i.customerPhone,
    p_address: i.address,
    p_lat: i.lat,
    p_lng: i.lng,
    p_date: i.date,
    p_time: i.time,
    p_instructions: i.instructions,
    p_priority: i.priority,
    p_repeat: i.repeat ?? 'none',
    p_repeat_count: i.repeat && i.repeat !== 'none' ? i.repeatCount ?? 2 : 1,
  })
}

export async function editAssignment(id: string, i: AssignmentInput): Promise<void> {
  await rpc('edit_assignment', {
    p_id: id,
    p_task_type: i.taskType,
    p_customer_id: i.customerId,
    p_customer: i.customer,
    p_customer_phone: i.customerPhone,
    p_address: i.address,
    p_lat: i.lat,
    p_lng: i.lng,
    p_date: i.date,
    p_time: i.time,
    p_instructions: i.instructions,
    p_priority: i.priority,
  })
}

export async function cancelAssignment(id: string, reason: string, series: boolean): Promise<void> {
  await rpc('cancel_assignment', { p_id: id, p_reason: reason, p_series: series })
}

/* ---------- customers ---------- */
export async function listCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase.from('customers').select('*').order('name', { ascending: true })
  fail(error)
  return (data ?? []) as unknown as Customer[]
}

export interface CustomerInput {
  id: string | null
  name: string
  phone: string
  address: string
  lat: number | null
  lng: number | null
  notes: string
}

export async function saveCustomer(c: CustomerInput): Promise<void> {
  await rpc('save_customer', { p_id: c.id, p_name: c.name, p_phone: c.phone, p_address: c.address, p_lat: c.lat, p_lng: c.lng, p_notes: c.notes })
}

export async function setCustomerActive(id: string, active: boolean): Promise<void> {
  await rpc('set_customer_active', { p_id: id, p_active: active })
}

/* ---------- service report ---------- */
export async function getServiceReport(assignmentId: string): Promise<ServiceReport | null> {
  const { data, error } = await supabase.from('service_reports').select('*').eq('assignment_id', assignmentId).maybeSingle()
  fail(error)
  return (data ?? null) as unknown as ServiceReport | null
}

export interface ServiceReportInput {
  chemicals: Chemical[]
  areas: string
  findings: string
  recommendations: string
  signer: string
  signaturePath: string | null
}

export async function saveServiceReport(assignmentId: string, i: ServiceReportInput): Promise<void> {
  await rpc('worker_save_service_report', {
    p_id: assignmentId,
    p_chemicals: i.chemicals,
    p_areas: i.areas,
    p_findings: i.findings,
    p_recommendations: i.recommendations,
    p_signer: i.signer,
    p_signature_path: i.signaturePath,
  })
}

/* ---------- attendance ---------- */
export async function listAttendance(opts: { workerId?: string; from?: string } = {}): Promise<AttendanceRow[]> {
  let q = supabase.from('attendance').select('*')
  if (opts.workerId) q = q.eq('worker_id', opts.workerId)
  if (opts.from) q = q.gte('work_date', opts.from)
  const { data, error } = await q.order('work_date', { ascending: false }).limit(120)
  fail(error)
  return (data ?? []) as unknown as AttendanceRow[]
}

export interface NewWorker {
  employee_id: string
  full_name: string
  phone: string
  password: string
}

/** Calls an Edge Function and turns any failure into a readable message. */
async function callFunction(name: string, body: unknown, fallback: string): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> })
  if (error) {
    let message = fallback
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try {
        const b = (await ctx.json()) as { error?: string }
        if (b.error) message = b.error
      } catch {
        /* keep the generic message */
      }
    } else if ((error as { message?: string }).message?.includes('Failed to send')) {
      message = `The ${name} service is not reachable. Check that the ${name} function is deployed.`
    }
    throw new Error(message)
  }
  const b = data as { error?: string } | null
  if (b?.error) throw new Error(b.error)
  return data
}

/** Opens a Google short link (maps.app.goo.gl, share.google) and returns its coordinates. Runs in the `resolve-map-link` Edge Function. */
export async function resolveMapLink(url: string): Promise<{ lat: number; lng: number }> {
  const d = (await callFunction('resolve-map-link', { url }, 'Could not open that link. Paste the full link from the address bar instead.')) as { lat?: number; lng?: number } | null
  if (typeof d?.lat !== 'number' || typeof d?.lng !== 'number') throw new Error('Could not find a location in that link.')
  return { lat: d.lat, lng: d.lng }
}

/** Creates a worker login under the signed-in supervisor. Runs in the `create-worker` Edge Function, because it needs the service-role key. */
export async function createWorker(w: NewWorker): Promise<void> {
  await callFunction('create-worker', w, 'Could not add the worker. Please try again.')
}

export type WorkerAction = 'reset_password' | 'deactivate' | 'reactivate'

/** Resets a worker's password, or deactivates / reactivates the worker. Runs in the `manage-worker` Edge Function. */
export async function manageWorker(workerId: string, action: WorkerAction, password?: string): Promise<void> {
  await callFunction('manage-worker', { worker_id: workerId, action, password }, 'Could not update the worker. Please try again.')
}

/* ---------- supervisor accounts (main supervisors only) ---------- */
export interface AddedSupervisor {
  profile_id: string
  employee_id: string
  full_name: string
  phone: string | null
  active: boolean
  worker_count: number
  open_jobs: number
}

/** True when the signed-in supervisor may add other supervisors (they were not added from the app themselves). */
export async function isMainSupervisor(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_main_supervisor')
  fail(error)
  return data === true
}

export async function listAddedSupervisors(): Promise<AddedSupervisor[]> {
  const { data, error } = await supabase.rpc('list_added_supervisors')
  fail(error)
  return (data ?? []) as unknown as AddedSupervisor[]
}

export async function createSupervisor(s: NewWorker): Promise<void> {
  await callFunction('manage-supervisor', { action: 'create', ...s }, 'Could not add the supervisor. Please try again.')
}

/** Resets a supervisor's password, or deactivates / reactivates them. Runs in the `manage-supervisor` Edge Function. */
export async function manageSupervisor(supervisorId: string, action: WorkerAction, password?: string): Promise<void> {
  await callFunction('manage-supervisor', { action, supervisor_id: supervisorId, password }, 'Could not update the supervisor. Please try again.')
}

/* ---------- task types ---------- */
export async function getTaskTypes(): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_task_types')
  fail(error)
  return (data ?? []) as unknown as string[]
}

export async function addTaskType(name: string): Promise<void> {
  await rpc('add_task_type', { p_name: name })
}

export async function removeTaskType(name: string): Promise<void> {
  await rpc('remove_task_type', { p_name: name })
}
