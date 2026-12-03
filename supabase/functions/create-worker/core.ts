// Pure logic for the create-worker Edge Function (no Deno or Supabase imports, so it can be unit-tested in Node).
// A signed-in, active SUPERVISOR may create WORKER accounts under themselves. Nothing else.

export interface Admin {
  getProfile(id: string): Promise<{ role: string; active: boolean } | null>
  employeeIdExists(employeeId: string): Promise<boolean>
  createAuthUser(email: string, password: string): Promise<{ id: string } | { error: string }>
  deleteAuthUser(id: string): Promise<void>
  insertProfile(row: { id: string; employee_id: string; full_name: string; phone: string | null; role: 'worker' }): Promise<string | null>
  insertWorker(row: { profile_id: string; supervisor_id: string }): Promise<string | null>
}

export interface Input {
  employee_id?: unknown
  full_name?: unknown
  phone?: unknown
  password?: unknown
}

export interface Result {
  status: number
  body: { ok: true; employee_id: string; full_name: string } | { error: string }
}

const err = (status: number, error: string): Result => ({ status, body: { error } })

export async function createWorker(callerId: string | null, input: Input, admin: Admin, emailDomain: string): Promise<Result> {
  if (!callerId) return err(401, 'Please sign in again.')
  if (!emailDomain) return err(500, 'Server is missing EMPLOYEE_EMAIL_DOMAIN.')

  const caller = await admin.getProfile(callerId)
  if (!caller || !caller.active || caller.role !== 'supervisor') return err(403, 'Only supervisors can add workers.')

  const employeeId = typeof input.employee_id === 'string' ? input.employee_id.trim() : ''
  const fullName = typeof input.full_name === 'string' ? input.full_name.trim().replace(/\s+/g, ' ') : ''
  const phone = typeof input.phone === 'string' && input.phone.trim() ? input.phone.trim() : null
  const password = typeof input.password === 'string' ? input.password : ''

  if (!/^[A-Za-z0-9._-]{2,32}$/.test(employeeId)) return err(400, 'Employee ID may only contain letters, numbers, dot, dash and underscore (2-32 characters).')
  if (fullName.length < 2 || fullName.length > 80) return err(400, 'Enter the worker\'s full name.')
  if (phone && !/^[0-9+()\-\s]{6,20}$/.test(phone)) return err(400, 'Enter a valid phone number or leave it empty.')
  if (password.length < 8 || password.length > 72) return err(400, 'Password must be 8 to 72 characters.')

  if (await admin.employeeIdExists(employeeId)) return err(409, `Employee ID ${employeeId} is already in use.`)

  const created = await admin.createAuthUser(`${employeeId.toLowerCase()}@${emailDomain}`, password)
  if ('error' in created) return err(409, created.error)

  const rollback = async (message: string): Promise<Result> => {
    await admin.deleteAuthUser(created.id)
    return err(500, message)
  }
  const p = await admin.insertProfile({ id: created.id, employee_id: employeeId, full_name: fullName, phone, role: 'worker' })
  if (p) return rollback(p)
  const w = await admin.insertWorker({ profile_id: created.id, supervisor_id: callerId })
  if (w) return rollback(w)

  return { status: 200, body: { ok: true, employee_id: employeeId, full_name: fullName } }
}
