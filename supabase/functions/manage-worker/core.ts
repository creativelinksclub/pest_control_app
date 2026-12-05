/** Resets a worker's password, or deactivates / reactivates a worker. Only the worker's own supervisor may do this. */
export interface Admin {
  getProfile(id: string): Promise<{ role: string; active: boolean } | null>
  /** The worker, only if it belongs to this supervisor. */
  getTeamWorker(workerId: string, supervisorId: string): Promise<{ id: string; employee_id: string; active: boolean } | null>
  openJobCount(workerId: string): Promise<number>
  setPassword(id: string, password: string): Promise<string | null>
  setActive(id: string, active: boolean): Promise<string | null>
}

export type Action = 'reset_password' | 'deactivate' | 'reactivate'

export interface Input {
  worker_id?: unknown
  action?: unknown
  password?: unknown
}

export interface Result {
  status: number
  body: { ok: true; action: Action; employee_id: string } | { error: string }
}

const err = (status: number, error: string): Result => ({ status, body: { error } })
const ACTIONS: Action[] = ['reset_password', 'deactivate', 'reactivate']

export async function manageWorker(callerId: string | null, input: Input, admin: Admin): Promise<Result> {
  if (!callerId) return err(401, 'Please sign in again.')
  const caller = await admin.getProfile(callerId)
  if (!caller || !caller.active || caller.role !== 'supervisor') return err(403, 'Only supervisors can manage workers.')

  const workerId = typeof input.worker_id === 'string' ? input.worker_id : ''
  const action = ACTIONS.find((a) => a === input.action)
  if (!workerId || !action) return err(400, 'Invalid request.')

  const worker = await admin.getTeamWorker(workerId, callerId)
  if (!worker) return err(403, 'This worker is not on your team.')

  if (action === 'reset_password') {
    const password = typeof input.password === 'string' ? input.password : ''
    if (password.length < 8 || password.length > 72) return err(400, 'Password must be 8 to 72 characters.')
    const e = await admin.setPassword(worker.id, password)
    if (e) return err(500, e)
  } else if (action === 'deactivate') {
    if (!worker.active) return err(409, 'This worker is already deactivated.')
    if ((await admin.openJobCount(worker.id)) > 0) return err(409, 'This worker still has open jobs. Cancel or finish them first, then deactivate.')
    const e = await admin.setActive(worker.id, false)
    if (e) return err(500, e)
  } else {
    if (worker.active) return err(409, 'This worker is already active.')
    const e = await admin.setActive(worker.id, true)
    if (e) return err(500, e)
  }
  return { status: 200, body: { ok: true, action, employee_id: worker.employee_id } }
}
