// Pure logic for the manage-supervisor Edge Function (no Deno or Supabase imports, so it can be unit-tested in Node).
// A MAIN supervisor (one that was not added from the app) may add supervisors, reset their password, and deactivate or
// reactivate them. It can only touch supervisors it added itself. Added supervisors cannot add or manage others.

export interface SupervisorRow {
  id: string
  employee_id: string
  active: boolean
  /** The supervisor who added this one; null for a main supervisor. */
  created_by: string | null
}

export interface Admin {
  /** The supervisor with this id, or null if there is no such supervisor. */
  getSupervisor(id: string): Promise<SupervisorRow | null>
  employeeIdExists(employeeId: string): Promise<boolean>
  createAuthUser(email: string, password: string): Promise<{ id: string } | { error: string }>
  deleteAuthUser(id: string): Promise<void>
  insertProfile(row: { id: string; employee_id: string; full_name: string; phone: string | null; role: 'supervisor' }): Promise<string | null>
  insertSupervisor(row: { profile_id: string; created_by: string }): Promise<string | null>
  activeWorkerCount(supervisorId: string): Promise<number>
  openJobCount(supervisorId: string): Promise<number>
  setPassword(id: string, password: string): Promise<string | null>
  setActive(id: string, active: boolean): Promise<string | null>
}

export type Action = 'create' | 'reset_password' | 'deactivate' | 'reactivate'

export interface Input {
  action?: unknown
  supervisor_id?: unknown
  employee_id?: unknown
  full_name?: unknown
  phone?: unknown
  password?: unknown
}

export interface Result {
  status: number
  body: { ok: true; action: Action; employee_id: string; full_name?: string } | { error: string }
}

const err = (status: number, error: string): Result => ({ status, body: { error } })
const ACTIONS: Action[] = ['create', 'reset_password', 'deactivate', 'reactivate']

export async function manageSupervisor(callerId: string | null, input: Input, admin: Admin, emailDomain: string): Promise<Result> {
  if (!callerId) return err(401, 'Please sign in again.')
  if (!emailDomain) return err(500, 'Server is missing EMPLOYEE_EMAIL_DOMAIN.')

  const caller = await admin.getSupervisor(callerId)
  if (!caller || !caller.active) return err(403, 'Only supervisors can manage supervisor accounts.')
  if (caller.created_by !== null) return err(403, 'Only a main supervisor account can manage supervisor accounts.')

  const action = ACTIONS.find((a) => a === input.action)
  if (!action) return err(400, 'Invalid request.')
  const password = typeof input.password === 'string' ? input.password : ''
  if (action === 'create' || action === 'reset_password') {
    if (password.length < 8 || password.length > 72) return err(400, 'Password must be 8 to 72 characters.')
  }

  if (action === 'create') {
    const employeeId = typeof input.employee_id === 'string' ? input.employee_id.trim() : ''
    const fullName = typeof input.full_name === 'string' ? input.full_name.trim().replace(/\s+/g, ' ') : ''
    const phone = typeof input.phone === 'string' && input.phone.trim() ? input.phone.trim() : null
    if (!/^[A-Za-z0-9._-]{2,32}$/.test(employeeId)) return err(400, 'Employee ID may only contain letters, numbers, dot, dash and underscore (2-32 characters).')
    if (fullName.length < 2 || fullName.length > 80) return err(400, "Enter the supervisor's full name.")
    if (phone && !/^[0-9+()\-\s]{6,20}$/.test(phone)) return err(400, 'Enter a valid phone number or leave it empty.')
    if (await admin.employeeIdExists(employeeId)) return err(409, `Employee ID ${employeeId} is already in use.`)

    const created = await admin.createAuthUser(`${employeeId.toLowerCase()}@${emailDomain}`, password)
    if ('error' in created) return err(409, created.error)
    const rollback = async (message: string): Promise<Result> => {
      await admin.deleteAuthUser(created.id)
      return err(500, message)
    }
    const p = await admin.insertProfile({ id: created.id, employee_id: employeeId, full_name: fullName, phone, role: 'supervisor' })
    if (p) return rollback(p)
    const s = await admin.insertSupervisor({ profile_id: created.id, created_by: callerId })
    if (s) return rollback(s)
    return { status: 200, body: { ok: true, action, employee_id: employeeId, full_name: fullName } }
  }

  const targetId = typeof input.supervisor_id === 'string' ? input.supervisor_id : ''
  if (!targetId) return err(400, 'Invalid request.')
  const target = await admin.getSupervisor(targetId)
  if (!target || target.created_by !== callerId) return err(403, 'You can only manage supervisors that you added.')

  if (action === 'reset_password') {
    const e = await admin.setPassword(target.id, password)
    if (e) return err(500, e)
  } else if (action === 'deactivate') {
    if (!target.active) return err(409, 'This supervisor is already deactivated.')
    if ((await admin.activeWorkerCount(target.id)) > 0) return err(409, 'This supervisor still has active workers. Deactivate those workers first.')
    if ((await admin.openJobCount(target.id)) > 0) return err(409, 'This supervisor still has open jobs. Cancel or finish them first, then deactivate.')
    const e = await admin.setActive(target.id, false)
    if (e) return err(500, e)
  } else {
    if (target.active) return err(409, 'This supervisor is already active.')
    const e = await admin.setActive(target.id, true)
    if (e) return err(500, e)
  }
  return { status: 200, body: { ok: true, action, employee_id: target.employee_id } }
}
