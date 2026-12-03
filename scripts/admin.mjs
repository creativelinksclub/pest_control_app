// Administrator tool: create accounts, reset passwords, (de)activate users.
// Uses the Supabase SERVICE ROLE key – run on your own machine only.
//
//   npm run admin -- create --id S001 --name "Asha Rao" --role supervisor --password "Temp#1234" --phone 98xxxxxx
//   npm run admin -- create --id W001 --name "Ravi Kumar" --role worker --supervisor S001 --password "Temp#1234"
//   npm run admin -- reset-password --id W001 --password "NewTemp#5678"
//   npm run admin -- deactivate --id W001      (or: activate)
//   npm run admin -- requests                  (pending password-reset requests)

import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const domain = process.env.EMPLOYEE_EMAIL_DOMAIN
if (!url || !key || !domain) {
  console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and EMPLOYEE_EMAIL_DOMAIN in .env.admin')
  process.exit(1)
}
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const [cmd, ...rest] = process.argv.slice(2)
const flags = {}
for (let i = 0; i < rest.length; i += 2) flags[rest[i].replace(/^--/, '')] = rest[i + 1]

const email = (id) => `${id.trim().toLowerCase()}@${domain}`
const fail = (m) => { console.error('Error:', m); process.exit(1) }

async function findProfile(employeeId) {
  const { data, error } = await sb.from('profiles').select('*').ilike('employee_id', employeeId.trim()).maybeSingle()
  if (error) fail(error.message)
  if (!data) fail(`No user with Employee ID ${employeeId}`)
  return data
}

async function create() {
  const { id, name, role, password, phone, supervisor } = flags
  if (!id || !name || !role || !password) fail('--id, --name, --role and --password are required')
  if (!/^[A-Za-z0-9._-]{2,32}$/.test(id)) fail('Employee ID may only contain letters, numbers, dot, dash, underscore')
  if (!['supervisor', 'worker', 'admin'].includes(role)) fail('--role must be supervisor, worker or admin')
  if (password.length < 8) fail('Password must be at least 8 characters')

  let supervisorId = null
  if (role === 'worker') {
    if (!supervisor) fail('--supervisor <employee id> is required for workers')
    const s = await findProfile(supervisor)
    if (s.role !== 'supervisor') fail(`${supervisor} is not a supervisor`)
    supervisorId = s.id
  }

  const { data: created, error } = await sb.auth.admin.createUser({ email: email(id), password, email_confirm: true })
  if (error) fail(error.message)
  const uid = created.user.id
  const rollback = async (msg) => { await sb.auth.admin.deleteUser(uid); fail(msg) }

  const p = await sb.from('profiles').insert({ id: uid, employee_id: id.trim(), full_name: name, phone: phone ?? null, role })
  if (p.error) await rollback(p.error.message)
  if (role === 'supervisor') {
    const r = await sb.from('supervisors').insert({ profile_id: uid })
    if (r.error) await rollback(r.error.message)
  }
  if (role === 'worker') {
    const r = await sb.from('workers').insert({ profile_id: uid, supervisor_id: supervisorId })
    if (r.error) await rollback(r.error.message)
  }
  console.log(`Created ${role} ${id} (${name})`)
}

async function resetPassword() {
  const { id, password } = flags
  if (!id || !password) fail('--id and --password are required')
  if (password.length < 8) fail('Password must be at least 8 characters')
  const p = await findProfile(id)
  const { error } = await sb.auth.admin.updateUserById(p.id, { password })
  if (error) fail(error.message)
  await sb.from('password_reset_requests').update({ handled: true }).ilike('employee_id', id.trim())
  console.log(`Password reset for ${id}`)
}

async function setActive(active) {
  const { id } = flags
  if (!id) fail('--id is required')
  const p = await findProfile(id)
  const up = await sb.from('profiles').update({ active }).eq('id', p.id)
  if (up.error) fail(up.error.message)
  const { error } = await sb.auth.admin.updateUserById(p.id, { ban_duration: active ? 'none' : '876000h' })
  if (error) fail(error.message)
  console.log(`${id} is now ${active ? 'active' : 'deactivated'}`)
}

async function requests() {
  const { data, error } = await sb.from('password_reset_requests').select('*').eq('handled', false).order('created_at')
  if (error) fail(error.message)
  if (!data.length) return console.log('No pending requests')
  for (const r of data) console.log(`${r.employee_id}\t${r.created_at}`)
}

switch (cmd) {
  case 'create': await create(); break
  case 'reset-password': await resetPassword(); break
  case 'deactivate': await setActive(false); break
  case 'activate': await setActive(true); break
  case 'requests': await requests(); break
  default: fail('Commands: create | reset-password | deactivate | activate | requests')
}
