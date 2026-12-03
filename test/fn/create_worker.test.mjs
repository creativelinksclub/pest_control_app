// Unit tests for the create-worker Edge Function logic, run against an in-memory fake of the database.
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const esbuild = createRequire(TOOLS + '/')('esbuild')
const out = await esbuild.build({ entryPoints: [path.join(here, '../../supabase/functions/create-worker/core.ts')], bundle: true, format: 'esm', write: false })
const { createWorker } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))

let pass = 0, fail = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '->', e.message) } }
const must = (c, m) => { if (!c) throw new Error(m) }

function world(opts = {}) {
  const w = { profiles: [{ id: 's1', role: 'supervisor', active: true, employee_id: 'S001' }, { id: 'w1', role: 'worker', active: true, employee_id: 'W001' }, { id: 's2', role: 'supervisor', active: false, employee_id: 'S002' }], workers: [], users: [], deleted: [], failProfile: opts.failProfile, failWorker: opts.failWorker }
  w.admin = {
    async getProfile(id) { return w.profiles.find((p) => p.id === id) ?? null },
    async employeeIdExists(e) { return w.profiles.some((p) => p.employee_id.toLowerCase() === e.toLowerCase()) },
    async createAuthUser(email, pw) { if (w.users.some((u) => u.email === email)) return { error: 'User already registered' }; const u = { id: 'u' + (w.users.length + 1), email, pw }; w.users.push(u); return { id: u.id } },
    async deleteAuthUser(id) { w.deleted.push(id); w.users = w.users.filter((u) => u.id !== id) },
    async insertProfile(r) { if (w.failProfile) return 'profile failed'; w.profiles.push({ ...r, active: true }); return null },
    async insertWorker(r) { if (w.failWorker) return 'worker failed'; w.workers.push(r); return null },
  }
  return w
}
const good = { employee_id: 'W050', full_name: ' Ravi   Kumar ', phone: '98000 00000', password: 'Temp#12345' }
const run = (w, caller, input) => createWorker(caller, input, w.admin, 'acme.com')

await t('supervisor creates a worker under themselves; name is tidied; email uses the domain', async () => {
  const w = world(); const r = await run(w, 's1', good)
  must(r.status === 200 && r.body.ok, JSON.stringify(r))
  must(w.users[0].email === 'w050@acme.com', 'email')
  must(w.workers[0].supervisor_id === 's1', 'supervisor link')
  must(w.profiles.find((p) => p.employee_id === 'W050').full_name === 'Ravi Kumar', 'name')
  must(w.profiles.find((p) => p.employee_id === 'W050').role === 'worker', 'role')
})
await t('not signed in is refused', async () => { const w = world(); const r = await run(w, null, good); must(r.status === 401 && w.users.length === 0, 'allowed') })
await t('a worker cannot add workers', async () => { const w = world(); const r = await run(w, 'w1', good); must(r.status === 403 && w.users.length === 0, 'allowed') })
await t('an inactive supervisor cannot add workers', async () => { const w = world(); const r = await run(w, 's2', good); must(r.status === 403, 'allowed') })
await t('unknown caller is refused', async () => { const w = world(); const r = await run(w, 'ghost', good); must(r.status === 403, 'allowed') })
await t('role in the request is ignored: always creates a worker', async () => {
  const w = world(); await run(w, 's1', { ...good, role: 'admin', supervisor_id: 's2' })
  must(w.profiles.find((p) => p.employee_id === 'W050').role === 'worker' && w.workers[0].supervisor_id === 's1', 'escalated')
})
for (const [label, patch] of [['bad id characters', { employee_id: 'W 05/0' }], ['short id', { employee_id: 'W' }], ['empty name', { full_name: ' ' }], ['bad phone', { phone: 'abc' }], ['short password', { password: 'short' }], ['non-string password', { password: 12345678 }]]) {
  await t('validation: ' + label, async () => { const w = world(); const r = await run(w, 's1', { ...good, ...patch }); must(r.status === 400 && w.users.length === 0, JSON.stringify(r)) })
}
await t('phone is optional', async () => { const w = world(); const r = await run(w, 's1', { ...good, phone: '' }); must(r.status === 200 && w.profiles.at(-1).phone === null, JSON.stringify(r)) })
await t('duplicate Employee ID (any letter case) is refused', async () => { const w = world(); const r = await run(w, 's1', { ...good, employee_id: 'w001' }); must(r.status === 409 && w.users.length === 0, JSON.stringify(r)) })
await t('an Employee ID used by a deactivated person cannot be reused', async () => {
  const w = world(); w.profiles.push({ id: 'w9', role: 'worker', active: false, employee_id: 'W090' })
  const r = await run(w, 's1', { ...good, employee_id: 'W090' }); must(r.status === 409 && w.users.length === 0, JSON.stringify(r))
})
await t('failed profile insert rolls the login back', async () => { const w = world({ failProfile: true }); const r = await run(w, 's1', good); must(r.status === 500 && w.users.length === 0 && w.deleted.length === 1, 'left a login behind') })
await t('failed worker link rolls the login back', async () => { const w = world({ failWorker: true }); const r = await run(w, 's1', good); must(r.status === 500 && w.users.length === 0, 'left a login behind') })
await t('missing email domain is a server error, nothing created', async () => { const w = world(); const r = await createWorker('s1', good, w.admin, ''); must(r.status === 500 && w.users.length === 0, 'created') })
console.log(`\n${pass}/${pass + fail} function checks passed`)
process.exit(fail ? 1 : 0)
