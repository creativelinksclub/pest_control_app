// Unit tests for the manage-supervisor Edge Function logic, run against an in-memory fake of the database.
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const esbuild = createRequire(TOOLS + '/')('esbuild')
const out = await esbuild.build({ entryPoints: [path.join(here, '../../supabase/functions/manage-supervisor/core.ts')], bundle: true, format: 'esm', write: false })
const { manageSupervisor } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))

let pass = 0, fail = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '->', e.message) } }
const must = (c, m) => { if (!c) throw new Error(m) }

function world(opts = {}) {
  const w = {
    sup: [
      { id: 'main', employee_id: 'S001', active: true, created_by: null },
      { id: 'main2', employee_id: 'S002', active: true, created_by: null },
      { id: 'a1', employee_id: 'S101', active: true, created_by: 'main' },
      { id: 'a2', employee_id: 'S102', active: false, created_by: 'main' },
      { id: 'b1', employee_id: 'S201', active: true, created_by: 'main2' },
      { id: 'gone', employee_id: 'S300', active: false, created_by: null },
    ],
    workers: { a1: opts.a1Workers ?? 0 }, open: { a1: opts.a1Open ?? 0 }, passwords: {}, created: [], deleted: [], failProfile: opts.failProfile, failSup: opts.failSup, failSetActive: opts.failSetActive, authFail: opts.authFail,
  }
  w.admin = {
    async getSupervisor(id) { return w.sup.find((s) => s.id === id) ?? null },
    async employeeIdExists(e) { return w.sup.some((s) => s.employee_id.toLowerCase() === e.toLowerCase()) || ['W001'].includes(e.toUpperCase()) },
    async createAuthUser(email, pw) { if (w.authFail) return { error: 'auth down' }; w.created.push({ email, pw }); return { id: 'new1' } },
    async deleteAuthUser(id) { w.deleted.push(id) },
    async insertProfile(row) { if (w.failProfile) return 'profile failed'; w.profileRow = row; return null },
    async insertSupervisor(row) { if (w.failSup) return 'supervisor failed'; w.sup.push({ id: row.profile_id, employee_id: w.profileRow.employee_id, active: true, created_by: row.created_by }); return null },
    async activeWorkerCount(id) { return w.workers[id] ?? 0 },
    async openJobCount(id) { return w.open[id] ?? 0 },
    async setPassword(id, pw) { w.passwords[id] = pw; return null },
    async setActive(id, active) { if (w.failSetActive) return 'update failed'; w.sup.find((s) => s.id === id).active = active; return null },
  }
  return w
}
const run = (w, caller, input, domain = 'pestcare.com') => manageSupervisor(caller, input, w.admin, domain)
const make = (over = {}) => ({ action: 'create', employee_id: 'S900', full_name: 'New Boss', phone: '9800000000', password: 'Fresh#Pass1', ...over })

await t('a main supervisor adds a supervisor, recorded as added by them', async () => {
  const w = world(); const r = await run(w, 'main', make())
  must(r.status === 200 && r.body.employee_id === 'S900', JSON.stringify(r))
  must(w.created[0].email === 's900@pestcare.com', w.created[0].email)
  must(w.profileRow.role === 'supervisor', 'role')
  must(w.sup.find((s) => s.id === 'new1').created_by === 'main', 'created_by')
})
await t('an added supervisor cannot add supervisors', async () => { const w = world(); const r = await run(w, 'a1', make()); must(r.status === 403 && w.created.length === 0, JSON.stringify(r)) })
await t('a deactivated or unknown caller is refused', async () => {
  for (const c of ['gone', 'nobody', null]) { const w = world(); const r = await run(w, c, make()); must((r.status === 403 || r.status === 401) && w.created.length === 0, c) }
})
await t('input is validated (id, name, phone, password)', async () => {
  const bad = [make({ employee_id: 'a b' }), make({ employee_id: '' }), make({ full_name: ' ' }), make({ phone: 'abc' }), make({ password: '1234567' }), make({ password: 'x'.repeat(73) }), make({ password: 12345678 }), { action: 'nope' }, {}]
  for (const input of bad) { const w = world(); const r = await run(w, 'main', input); must(r.status === 400 && w.created.length === 0, JSON.stringify(input) + ' -> ' + r.status) }
})
await t('a duplicate Employee ID is refused (case-insensitive, also against workers)', async () => {
  for (const id of ['s101', 'W001']) { const w = world(); const r = await run(w, 'main', make({ employee_id: id })); must(r.status === 409 && w.created.length === 0, id) }
})
await t('a missing email domain is a server error and creates nothing', async () => { const w = world(); const r = await run(w, 'main', make(), ''); must(r.status === 500 && w.created.length === 0, JSON.stringify(r)) })
await t('a login that already exists in auth is refused', async () => { const w = world({ authFail: true }); const r = await run(w, 'main', make()); must(r.status === 409, JSON.stringify(r)) })
await t('a failed profile or supervisor insert deletes the new login again', async () => {
  for (const o of [{ failProfile: true }, { failSup: true }]) { const w = world(o); const r = await run(w, 'main', make()); must(r.status === 500 && w.deleted[0] === 'new1', JSON.stringify(r)) }
})
await t('resets the password of a supervisor they added', async () => { const w = world(); const r = await run(w, 'main', { action: 'reset_password', supervisor_id: 'a1', password: 'Fresh#Pass1' }); must(r.status === 200 && w.passwords.a1 === 'Fresh#Pass1', JSON.stringify(r)) })
await t('cannot manage another main supervisor, itself, or someone else\'s supervisor', async () => {
  for (const id of ['main2', 'main', 'b1', 'nobody']) for (const action of ['reset_password', 'deactivate', 'reactivate']) {
    const w = world(); const r = await run(w, 'main', { action, supervisor_id: id, password: 'Fresh#Pass1' }); must(r.status === 403 && !w.passwords[id], `${action} ${id} -> ${r.status}`)
  }
})
await t('an added supervisor cannot manage anyone', async () => { const w = world(); const r = await run(w, 'a1', { action: 'reset_password', supervisor_id: 'a2', password: 'Fresh#Pass1' }); must(r.status === 403 && !w.passwords.a2, JSON.stringify(r)) })
await t('deactivates a supervisor with no workers and no open jobs', async () => { const w = world(); const r = await run(w, 'main', { action: 'deactivate', supervisor_id: 'a1' }); must(r.status === 200 && !w.sup.find((s) => s.id === 'a1').active, JSON.stringify(r)) })
await t('deactivating is refused while they have active workers or open jobs', async () => {
  for (const o of [{ a1Workers: 2 }, { a1Open: 1 }]) { const w = world(o); const r = await run(w, 'main', { action: 'deactivate', supervisor_id: 'a1' }); must(r.status === 409 && w.sup.find((s) => s.id === 'a1').active, JSON.stringify(r)) }
})
await t('deactivate on an inactive and reactivate on an active supervisor are refused', async () => {
  const w = world(); must((await run(w, 'main', { action: 'deactivate', supervisor_id: 'a2' })).status === 409, 'deactivate inactive')
  must((await run(w, 'main', { action: 'reactivate', supervisor_id: 'a1' })).status === 409, 'reactivate active')
})
await t('reactivates an inactive supervisor they added', async () => { const w = world(); const r = await run(w, 'main', { action: 'reactivate', supervisor_id: 'a2' }); must(r.status === 200 && w.sup.find((s) => s.id === 'a2').active, JSON.stringify(r)) })
await t('a failed status change reports an error', async () => { const w = world({ failSetActive: true }); const r = await run(w, 'main', { action: 'deactivate', supervisor_id: 'a1' }); must(r.status === 500, JSON.stringify(r)) })
await t('a reset with a short password is refused', async () => { const w = world(); const r = await run(w, 'main', { action: 'reset_password', supervisor_id: 'a1', password: 'short' }); must(r.status === 400 && !w.passwords.a1, JSON.stringify(r)) })

console.log(`\n${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
