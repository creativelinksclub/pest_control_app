// Unit tests for the manage-worker Edge Function logic, run against an in-memory fake of the database.
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const esbuild = createRequire(TOOLS + '/')('esbuild')
const out = await esbuild.build({ entryPoints: [path.join(here, '../../supabase/functions/manage-worker/core.ts')], bundle: true, format: 'esm', write: false })
const { manageWorker } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))

let pass = 0, fail = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name) } catch (e) { fail++; console.log('FAIL', name, '->', e.message) } }
const must = (c, m) => { if (!c) throw new Error(m) }

function world(opts = {}) {
  const w = {
    profiles: [
      { id: 's1', role: 'supervisor', active: true, employee_id: 'S001' }, { id: 's2', role: 'supervisor', active: true, employee_id: 'S002' }, { id: 's3', role: 'supervisor', active: false, employee_id: 'S003' },
      { id: 'w1', role: 'worker', active: true, employee_id: 'W001' }, { id: 'w2', role: 'worker', active: false, employee_id: 'W002' }, { id: 'w3', role: 'worker', active: true, employee_id: 'W003' },
    ],
    team: [['w1', 's1'], ['w2', 's1'], ['w3', 's2']], openJobs: { w1: opts.w1Open ? 1 : 0 }, passwords: {}, failSetActive: opts.failSetActive,
  }
  w.admin = {
    async getProfile(id) { return w.profiles.find((p) => p.id === id) ?? null },
    async getTeamWorker(wid, sid) { return w.team.some(([a, b]) => a === wid && b === sid) ? w.profiles.find((p) => p.id === wid) ?? null : null },
    async openJobCount(id) { return w.openJobs[id] ?? 0 },
    async setPassword(id, pw) { w.passwords[id] = pw; return null },
    async setActive(id, active) { if (w.failSetActive) return 'update failed'; w.profiles.find((p) => p.id === id).active = active; return null },
  }
  return w
}
const run = (w, caller, input) => manageWorker(caller, input, w.admin)

await t('supervisor resets their own worker\'s password', async () => { const w = world(); const r = await run(w, 's1', { worker_id: 'w1', action: 'reset_password', password: 'Fresh#Pass1' }); must(r.status === 200 && w.passwords.w1 === 'Fresh#Pass1', JSON.stringify(r)) })
await t('password length is checked (7 refused, 73 refused, non-string refused)', async () => {
  for (const pw of ['1234567', 'x'.repeat(73), 12345678, undefined]) { const w = world(); const r = await run(w, 's1', { worker_id: 'w1', action: 'reset_password', password: pw }); must(r.status === 400 && !w.passwords.w1, 'accepted ' + pw) }
})
await t('supervisor deactivates a worker with no open jobs', async () => { const w = world(); const r = await run(w, 's1', { worker_id: 'w1', action: 'deactivate' }); must(r.status === 200 && w.profiles.find((p) => p.id === 'w1').active === false, JSON.stringify(r)) })
await t('deactivating a worker with open jobs is refused and changes nothing', async () => { const w = world({ w1Open: true }); const r = await run(w, 's1', { worker_id: 'w1', action: 'deactivate' }); must(r.status === 409 && w.profiles.find((p) => p.id === 'w1').active, JSON.stringify(r)) })
await t('deactivating an already inactive worker is refused', async () => { const w = world(); const r = await run(w, 's1', { worker_id: 'w2', action: 'deactivate' }); must(r.status === 409, JSON.stringify(r)) })
await t('supervisor reactivates an inactive worker; an active one is refused', async () => {
  const w = world(); const r = await run(w, 's1', { worker_id: 'w2', action: 'reactivate' }); must(r.status === 200 && w.profiles.find((p) => p.id === 'w2').active, JSON.stringify(r))
  const r2 = await run(w, 's1', { worker_id: 'w1', action: 'reactivate' }); must(r2.status === 409, JSON.stringify(r2))
})
await t('another supervisor cannot manage this worker (any action)', async () => {
  for (const action of ['reset_password', 'deactivate', 'reactivate']) { const w = world(); const r = await run(w, 's2', { worker_id: 'w1', action, password: 'Fresh#Pass1' }); must(r.status === 403 && !w.passwords.w1 && w.profiles.find((p) => p.id === 'w1').active, action + ' allowed') }
})
await t('a supervisor cannot target another supervisor or themselves', async () => {
  for (const id of ['s2', 's1']) { const w = world(); const r = await run(w, 's1', { worker_id: id, action: 'reset_password', password: 'Fresh#Pass1' }); must(r.status === 403 && !w.passwords[id], 'allowed ' + id) }
})
await t('not signed in, a worker, an inactive supervisor and an unknown caller are all refused', async () => {
  const w = world()
  must((await run(w, null, { worker_id: 'w1', action: 'deactivate' })).status === 401, 'anonymous')
  for (const c of ['w3', 's3', 'ghost']) must((await run(w, c, { worker_id: 'w1', action: 'deactivate' })).status === 403, 'allowed ' + c)
  must(w.profiles.find((p) => p.id === 'w1').active, 'changed')
})
await t('unknown action or missing worker id is a 400', async () => { const w = world(); must((await run(w, 's1', { worker_id: 'w1', action: 'delete' })).status === 400, 'action'); must((await run(w, 's1', { action: 'deactivate' })).status === 400, 'id') })
await t('a failed update is reported', async () => { const w = world({ failSetActive: true }); const r = await run(w, 's1', { worker_id: 'w1', action: 'deactivate' }); must(r.status === 500, JSON.stringify(r)) })
console.log(`\n${pass}/${pass + fail} function checks passed`)
process.exit(fail ? 1 : 0)
