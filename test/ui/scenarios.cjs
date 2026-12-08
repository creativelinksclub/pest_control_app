// Real-life scenario tests that go beyond the main flow: awkward input, double taps, people changing mid-day, big volumes.
// Usage (after build + shell + local server on :8765): node test/ui/scenarios.cjs
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const { chromium } = require(TOOLS + '/playwright')
const fs = require('fs')
const URL = process.env.PREVIEW_URL || 'http://localhost:8765/sandbox.html'
const SHOTS = '/tmp/shots'
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync('/tmp/photos', { recursive: true })
fs.writeFileSync('/tmp/photos/notes.txt', 'this is not a photo')
fs.writeFileSync('/tmp/photos/fake.pdf', '%PDF-1.4 not really')

const results = []
let page, sup, wrk, S, W
async function t(id, name, fn) {
  try { await fn(); results.push({ id, name, pass: true }); console.log('PASS', id, name) }
  catch (e) { const detail = String(e.message || e).split('\n')[0].slice(0, 240); results.push({ id, name, pass: false, detail }); console.log('FAIL', id, name, '\n     ->', detail); try { await page.screenshot({ path: `${SHOTS}/SCEN-${id}.png` }) } catch {} }
}
const go = (frame, hash) => frame.evaluate((h) => { location.hash = '#' + h }, hash)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const see = async (loc, re) => { const l = re ? loc.filter({ hasText: re }) : loc; await l.first().waitFor({ state: 'visible', timeout: 5000 }) }
const must = (c, m) => { if (!c) throw new Error(m) }
const dbOf = async (f) => { await sleep(250); return (f || sup).evaluate(() => window.__PEST__.db) }
const overflow = (frame) => frame.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
async function login(frame, F, role, id, pw) {
  await go(frame, '/'); await see(F.getByRole('heading', { name: /Welcome/ }))
  await F.getByRole('link', { name: new RegExp('^' + role) }).first().click()
  await F.getByLabel('Employee ID').fill(id); await F.getByLabel('Password', { exact: true }).fill(pw)
  await F.getByRole('button', { name: 'Login' }).click()
}
async function logout(frame, F, base) {
  await go(frame, base + '/profile'); await F.getByRole('button', { name: /Log out/ }).last().click(); await see(F.getByRole('heading', { name: /Welcome/ }))
}
// Edit the simulated database directly (like an admin editing records) and tell both screens.
const mutate = async (fn, arg) => { await sup.evaluate(({ src, arg }) => { const db = window.__PEST__.db; (new Function('db', 'arg', src))(db, arg); window.__PEST_COMMIT__() }, { src: `(${fn.toString()})(db, arg)`, arg }); await sleep(400) }
const addJob = (o) => mutate((db, o) => {
  const base = db.assignments.find((a) => a.id === 'j1')
  const id = 'x' + Math.random().toString(36).slice(2, 7)
  const d = new Date(); d.setDate(d.getDate() + (o.dayOffset || 0))
  const date = d.toISOString().slice(0, 10)
  db.assignments.push({ ...base, id, worker_id: o.worker || 'w1', task_type: o.task || 'Ant Treatment', customer_name: o.customer || 'Scenario Co', customer_phone: '9800000000', address: o.address || 'Scenario Road', assignment_date: date, reporting_time: o.time || '09:00:00', status: o.status || 'assigned', priority: o.priority || 'normal', started_at: null, completed_at: null, instructions: null, outcome: null, worker_remarks: null, supervisor_remarks: null, reviewed_at: null, more_photos_requested: false, cancel_reason: null, series_id: null, series_no: null, series_total: null, customer_id: null, overdue_notified: false })
  db.__lastId = id
}, o)

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(URL); await sleep(1500)
  const shell = page.frames().find((f) => f.url().includes('shell.html')); const kids = shell.childFrames()
  sup = kids[0]; wrk = kids[1]
  S = page.frameLocator('#outer').frameLocator('#sup'); W = page.frameLocator('#outer').frameLocator('#wrk')

  console.log('\n== Sign-in and accounts ==')
  await t(2, 'Employee ID typed in lower case still signs in', async () => {
    await login(wrk, W, 'Worker', 'w001', 'demo1234'); await see(W.getByRole('heading', { name: /Good/ }))
  })
  await t(5, 'A worker deactivated while signed in loses access', async () => {
    await mutate((db) => { db.profiles.find((p) => p.id === 'w1').active = false })
    await go(wrk, '/worker/upcoming'); await sleep(800); await go(wrk, '/worker'); await sleep(1200)
    const txt = await wrk.evaluate(() => document.body.innerText)
    must(!/Cockroach Treatment/.test(txt), 'still sees jobs: ' + txt.slice(0, 120))
  })
  await t(5.1, 'A deactivated worker cannot sign in', async () => {
    try { await logout(wrk, W, '/worker') } catch { await go(wrk, '/') }
    await login(wrk, W, 'Worker', 'W001', 'demo1234'); await sleep(1200)
    const txt = await wrk.evaluate(() => document.body.innerText)
    must(!/Good (morning|afternoon|evening)/.test(txt) && !/Cockroach/.test(txt), 'got in: ' + txt.slice(0, 120))
    await mutate((db) => { db.profiles.find((p) => p.id === 'w1').active = true })
  })

  console.log('\n== Assigning awkward input ==')
  await login(sup, S, 'Supervisor', 'S001', 'demo1234'); await see(S.getByRole('heading', { name: 'Dashboard' }))
  const assign = async (o) => {
    await go(sup, '/supervisor/assign'); await see(S.getByRole('heading', { name: 'Assign Task' }))
    await S.getByLabel('Select Worker').selectOption({ label: o.worker })
    await S.getByLabel('Customer / Site Name').fill(o.customer); await S.getByLabel('Customer Phone').fill('9812300000')
    await S.getByLabel('Work Address').fill(o.address)
    await S.getByLabel('Location link').fill('12.9716, 77.5946'); await S.getByRole('button', { name: 'Use link' }).click()
    if (o.date) await S.getByLabel('Assignment Date').fill(o.date)
    if (o.time) await S.getByLabel('Reporting Time').fill(o.time)
    if (o.urgent) await S.getByRole('button', { name: 'urgent' }).click()
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText(/Task assigned to/))
  }
  const hindi = 'फ्लैट 4B, गांधी नगर, बेंगलुरु 🏠 — near "Temple" & <park>'
  await t(22, 'Address in Hindi with emoji, quotes and angle brackets is saved and shown unchanged', async () => {
    await assign({ worker: 'Meena Iyer (W002)', customer: 'Anil & Sons "Traders"', address: hindi, time: '11:00' })
    const a = (await dbOf()).assignments.find((x) => x.address === hindi)
    must(a && a.customer_name === 'Anil & Sons "Traders"', 'not saved exactly')
    await go(sup, '/supervisor'); await see(S.getByText(hindi).first())
  })
  await t(22.1, 'A very long address does not break the page layout', async () => {
    const long = 'Plot 12, Sector 9, ' + 'Very Long Industrial Estate Road '.repeat(12)
    await assign({ worker: 'Meena Iyer (W002)', customer: 'LongCo', address: long, time: '11:30' })
    for (const h of ['/supervisor', '/supervisor/assign', '/supervisor/calendar']) { await go(sup, h); await sleep(600); must((await overflow(sup)) <= 1, h + ' overflows by ' + (await overflow(sup))) }
    await go(wrk, '/'); await login(wrk, W, 'Worker', 'W002', 'demo1234'); await see(W.getByRole('heading', { name: /Good/ })); await sleep(500)
    must((await overflow(wrk)) <= 1, 'worker phone overflows by ' + (await overflow(wrk)))
  })
  await t(25, 'An urgent job shows an Urgent tag to the worker', async () => {
    await assign({ worker: 'Meena Iyer (W002)', customer: 'UrgentCo', address: '1 Urgent St', urgent: true, time: '12:00' })
    await go(wrk, '/worker'); await see(W.getByText('Urgent').first())
  })
  await t(26, 'A reporting time already past today shows as late/overdue to both people', async () => {
    await assign({ worker: 'Meena Iyer (W002)', customer: 'EarlyBirdCo', address: '2 Early St', time: '00:05' })
    await go(wrk, '/worker'); await see(W.getByText(/late/i).first())
    await go(sup, '/supervisor'); await see(S.getByText('Overdue').first())
  })
  await t(27, 'A date years ahead is accepted and listed under upcoming', async () => {
    await assign({ worker: 'Meena Iyer (W002)', customer: 'FutureCo', address: '3 Future St', date: '2031-06-15' })
    await go(sup, '/supervisor/assign'); await see(S.getByText('FutureCo').or(S.getByText('3 Future St')).first())
  })
  await t(29, 'Two jobs for the same worker at the same time are both created', async () => {
    await assign({ worker: 'Imran Khan (W003)', customer: 'ClashA', address: '4 Clash St', time: '15:00' })
    await assign({ worker: 'Imran Khan (W003)', customer: 'ClashB', address: '5 Clash St', time: '15:00' })
    const rows = (await dbOf()).assignments.filter((a) => /^Clash/.test(a.customer_name || ''))
    must(rows.length === 2 && rows.every((r) => r.reporting_time.startsWith('15:00')), 'rows ' + rows.length)
  })

  console.log('\n== Worker day ==')
  await t(34, 'A job on a future day has no Start Job button', async () => {
    await mutate((db) => { db.assignments.filter((a) => a.worker_id === 'w2' && a.assignment_date <= new Date().toISOString().slice(0, 10) && a.status === 'assigned').forEach((a) => { a.status = 'cancelled' }) })
    await addJob({ worker: 'w2', dayOffset: 3, task: 'Termite Treatment', customer: 'NextWeekCo', address: 'Cancel Me Lane' })
    await go(wrk, '/worker/upcoming'); await see(W.getByText('NextWeekCo'))
    must((await W.getByRole('link', { name: 'Start Job' }).count()) === 0, 'Start Job shown for a future job')
    await addJob({ worker: 'w2', dayOffset: 0, task: 'Mosquito Treatment', customer: 'TodayCo' })
    await go(wrk, '/worker'); await see(W.getByText('TodayCo')); await see(W.getByRole('link', { name: 'Start Job' }))
  })
  await t(35, '"I\'m On the Way" updates the job and tells the supervisor', async () => {
    const id = (await dbOf()).assignments.find((a) => a.customer_name === 'TodayCo').id
    await go(wrk, '/worker/jobs/' + id); await see(W.getByRole('button', { name: /On the Way/ }))
    await W.getByRole('button', { name: /On the Way/ }).click(); await see(W.getByText('On the Way').first())
    must((await dbOf()).assignments.find((a) => a.id === id).status === 'on_the_way', 'status not saved')
  })
  await t(42, 'A text file or PDF is not accepted as a site photo, and the worker is told why', async () => {
    const tid = (await dbOf()).assignments.find((a) => a.customer_name === 'TodayCo').id
    await mutate((db, id) => { const a = db.assignments.find((x) => x.id === id); a.status = 'in_progress'; a.started_at = new Date().toISOString() }, tid)
    await go(wrk, '/worker'); await go(wrk, '/worker/jobs/' + tid); await see(W.getByRole('heading', { name: /After Work Photos/ }))
    await W.locator('input[type=file][multiple]').first().setInputFiles(['/tmp/photos/notes.txt', '/tmp/photos/fake.pdf'])
    await see(W.getByText(/skipped because they are not photos/))
    must((await W.getByRole('button', { name: /Submit.*Photo/i }).count()) === 0 || await W.getByRole('button', { name: /Submit.*Photo/i }).first().isDisabled(), 'could submit a non-image')
    await W.locator('input[type=file][multiple]').first().setInputFiles(['/tmp/photos/notes.txt'])
    await see(W.getByText(/not a photo/))
  })
  await t(52, 'Double-tapping START JOB starts the job once', async () => {
    await addJob({ worker: 'w2', dayOffset: 0, task: 'Ant Treatment', customer: 'DoubleTapCo', address: 'Double Tap Road' })
    const id = (await dbOf()).assignments.find((a) => a.customer_name === 'DoubleTapCo').id
    await go(wrk, '/worker'); await go(wrk, '/worker/jobs/' + id); await see(W.getByRole('button', { name: /START JOB/ }))
    await W.getByRole('button', { name: /START JOB/ }).dblclick(); await sleep(1200)
    const d = await dbOf()
    must(d.assignments.find((a) => a.id === id).status === 'in_progress', 'not started')
    must(d.job_updates.filter((u) => u.assignment_id === id && u.event_type === 'started').length === 1, 'started more than once')
  })
  await t(54, 'A job cancelled by the supervisor while the worker has it open shows as cancelled', async () => {
    const id = (await dbOf()).assignments.find((a) => a.customer_name === 'NextWeekCo').id
    await go(wrk, '/worker/jobs/' + id); await see(W.getByText('Cancel Me Lane').first())
    await go(sup, '/supervisor'); await sleep(600); await go(sup, '/supervisor/assign'); await sleep(1200)
    if (!(await sup.evaluate(() => document.body.innerText)).includes('Cancel Me Lane')) { console.log('ROWS', JSON.stringify((await S.locator('div.card.flex-wrap').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').slice(0, 70)), null, 1)); throw new Error('supervisor list lacks the job; jobs in db=' + JSON.stringify((await dbOf()).assignments.filter((a) => a.address === 'Cancel Me Lane').map((a) => [a.status, a.assignment_date, a.supervisor_id])) + ' rows') }
    await S.locator('div.card', { hasText: 'Cancel Me Lane' }).last().getByRole('button', { name: 'Cancel' }).click()
    await S.getByLabel('Reason (optional)').fill('Customer travelling'); await S.getByRole('button', { name: 'Cancel assignment' }).click()
    await see(S.getByText(/Assignment cancelled/)); await sleep(1500)
    await see(W.getByText(/cancelled/i).first())
    must((await W.getByRole('button', { name: /START JOB/ }).count()) === 0, 'can still start a cancelled job')
  })

  console.log('\n== Optional map location and "no one at home" ==')
  const relogin = async (role, id, pw) => {
    await go(wrk, '/'); await sleep(800)
    if (!(await wrk.evaluate(() => document.body.innerText)).includes('Welcome')) await logout(wrk, W, '/worker')
    await login(wrk, W, role, id, pw); await see(W.getByRole('heading', { name: /Good/ }))
  }
  let nopin
  await t(90, 'A supervisor can assign a job without a map location', async () => {
    await go(sup, '/supervisor/assign'); await see(S.getByRole('heading', { name: 'Assign Task' }))
    await S.getByLabel('Select Worker').selectOption({ label: 'Ravi Kumar (W001)' })
    await S.getByLabel('Customer / Site Name').fill('NoPinCo'); await S.getByLabel('Customer Phone').fill('9845012345')
    await S.getByLabel('Work Address').fill('No Pin Lane 5, Bengaluru')
    await S.getByLabel('Reporting Time').fill('17:00')
    await see(S.getByText('Work Location (optional)'))
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText(/Task assigned to Ravi Kumar/))
    nopin = (await dbOf()).assignments.find((a) => a.customer_name === 'NoPinCo')
    must(nopin && nopin.latitude === null && nopin.longitude === null, 'job missing or has coordinates: ' + JSON.stringify(nopin))
  })
  await t(91, 'The worker gets an address-search Directions link and no map button for it', async () => {
    await relogin('Worker', 'W001', 'demo1234')
    await go(wrk, '/worker/jobs/' + nopin.id); await see(W.getByRole('heading', { name: nopin.task_type }))
    const href = await W.getByRole('link', { name: /Directions/ }).first().getAttribute('href')
    must(href.includes('maps/search') && href.includes(encodeURIComponent('No Pin Lane 5')), href)
    must((await W.getByRole('button', { name: /View Location/ }).count()) === 0, 'map button shown without a pin')
    await go(sup, '/supervisor/jobs/' + nopin.id); await see(S.getByRole('heading', { name: nopin.task_type }))
    must((await S.getByRole('button', { name: /Show map/ }).count()) === 0, 'supervisor map button shown without a pin')
    await see(S.getByRole('link', { name: /Open in Google Maps/ }))
  })
  await t(92, 'Customer Unavailable on a started job needs no photos and offers none', async () => {
    await go(wrk, '/worker/jobs/' + nopin.id); await see(W.getByRole('button', { name: /START JOB/ }))
    await W.getByRole('button', { name: /START JOB/ }).click(); await see(W.getByText('In Progress').first())
    must((await dbOf()).job_photos.filter((p) => p.assignment_id === nopin.id).length === 0, 'start created photos')
    await W.getByRole('button', { name: 'Customer Unavailable' }).click()
    await see(W.getByText(/No photos or service report are needed/))
    must((await W.getByRole('button', { name: /Take Photo|Upload Photo/ }).count()) === 0, 'photo buttons are offered')
    must((await W.getByRole('heading', { name: /After Work Photos|Service Report/ }).count()) === 0, 'photo or report sections shown')
    must(await W.getByRole('button', { name: /SUBMIT REPORT/ }).isDisabled(), 'can submit without saying what happened')
    await W.getByLabel(/Work Remarks/).fill('Nobody home, gate locked')
    await W.getByRole('button', { name: /SUBMIT REPORT/ }).click(); await see(W.getByText(/report has been sent/))
    const j = (await dbOf()).assignments.find((a) => a.id === nopin.id)
    must(j.status === 'issue_reported' && j.outcome === 'customer_unavailable', JSON.stringify([j.status, j.outcome]))
    must((await dbOf()).job_photos.filter((p) => p.assignment_id === nopin.id).length === 0, 'photos exist')
  })
  await t(93, 'Customer Unavailable before starting also needs no photos', async () => {
    await addJob({ worker: 'w1', dayOffset: 0, task: 'Ant Treatment', customer: 'NobodyHomeCo', address: 'Nobody Home Road' })
    const id = (await dbOf()).assignments.find((a) => a.customer_name === 'NobodyHomeCo').id
    await go(wrk, '/worker'); await go(wrk, '/worker/jobs/' + id); await see(W.getByRole('button', { name: /START JOB/ }))
    must((await W.getByRole('button', { name: /Take Photo|Upload Photo/ }).count()) === 0, 'photo buttons offered before start')
    await W.getByRole('button', { name: /Report a problem/ }).click()
    await W.getByRole('button', { name: 'Customer Unavailable' }).click()
    must((await W.getByRole('button', { name: /Take Photo|Upload Photo/ }).count()) === 0, 'photo buttons offered')
    await W.getByLabel(/Work Remarks/).fill('No one at home')
    await W.getByRole('button', { name: /SUBMIT REPORT/ }).click(); await see(W.getByText(/report has been sent/))
    const j = (await dbOf()).assignments.find((a) => a.id === id)
    must(j.status === 'issue_reported' && j.outcome === 'customer_unavailable', JSON.stringify([j.status, j.outcome]))
  })

  console.log('\n== Leaving the app ==')
  await t(73, 'After signing out, the Back button does not show private pages', async () => {
    await go(wrk, '/worker'); await see(W.getByRole('heading', { name: /Good/ }))
    await logout(wrk, W, '/worker')
    await wrk.evaluate(() => history.back()); await sleep(1000)
    const txt = await wrk.evaluate(() => document.body.innerText)
    must(!/Today's Work|Good (morning|afternoon|evening)/.test(txt), 'private page visible: ' + txt.slice(0, 100))
  })

  console.log('\n== A busy company (400 jobs) ==')
  await t(80, 'Dashboard, calendar and completed list stay usable with 400 jobs', async () => {
    await mutate((db) => {
      const base = db.assignments.find((a) => a.id === 'j1')
      for (let i = 0; i < 400; i++) {
        const d = new Date(); d.setDate(d.getDate() - (i % 30))
        db.assignments.push({ ...base, id: 'bulk' + i, worker_id: ['w1', 'w2', 'w3'][i % 3], task_type: ['Ant Treatment', 'Rodent Control', 'Termite Treatment'][i % 3], customer_name: 'Bulk ' + i, address: 'Bulk Road ' + i, assignment_date: d.toISOString().slice(0, 10), reporting_time: `${String(8 + (i % 9)).padStart(2, '0')}:00:00`, status: ['completed', 'assigned', 'awaiting_review', 'in_progress'][i % 4], series_id: null, series_no: null, series_total: null })
      }
    })
    for (const h of ['/supervisor', '/supervisor/calendar', '/supervisor/completed', '/supervisor/workers']) {
      const t0 = Date.now(); await go(sup, h); await sleep(300)
      await S.locator('main, h1').first().waitFor({ state: 'visible' })
      await S.locator('[role=status]').first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
      const ms = Date.now() - t0
      must(ms < 6000, `${h} took ${ms} ms`); must((await overflow(sup)) <= 1, `${h} overflows`)
    }
  })

  must(errs.length === 0, 'page errors: ' + errs.slice(0, 2).join(' | '))
  const p = results.filter((r) => r.pass).length
  console.log(`\n${p}/${results.length} scenario checks passed`)
  fs.writeFileSync(__dirname + '/scenarios_results.json', JSON.stringify(results, null, 1))
  await browser.close()
  process.exit(p === results.length ? 0 : 1)
})()
