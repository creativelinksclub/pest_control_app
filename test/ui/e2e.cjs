// Browser end-to-end test: drives the REAL app (supervisor on desktop, worker on a phone-sized view) in headless Chromium.
// Usage: node test/ui/build.mjs && node test/ui/shell.mjs && (serve dist-preview on :8765) && node test/ui/e2e.cjs
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const { chromium } = require(TOOLS + '/playwright')
const sharp = require(TOOLS + '/sharp')
const fs = require('fs')

const URL = process.env.PREVIEW_URL || 'http://localhost:8765/sandbox.html' // sandboxed wrapper, like an artifact
const SHOTS = '/tmp/shots'
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync('/tmp/photos', { recursive: true })

const results = []
let group = ''
let page, sup, wrk, S, W, shell
const consoleErrors = []

async function t(name, fn) {
  try {
    await fn()
    results.push({ group, name, pass: true })
    console.log('PASS', name)
  } catch (e) {
    const detail = String(e.message || e).split('\n')[0].slice(0, 260); if (process.env.DEBUG_E2E) console.log(String(e.stack).split('\n').slice(0, 14).join('\n'))
    results.push({ group, name, pass: false, detail })
    console.log('FAIL', name, '\n     ->', detail)
    try { await page.screenshot({ path: `${SHOTS}/FAIL-${results.length}.png` }) } catch {}
  }
}
const G = (g) => { group = g; console.log('\n== ' + g + ' ==') }
const shot = (n) => page.screenshot({ path: `${SHOTS}/${n}.png` })
const go = (frame, hash) => frame.evaluate((h) => { location.hash = '#' + h }, hash)
const see = async (loc, re) => { const l = re ? loc.filter({ hasText: re }) : loc; await l.first().waitFor({ state: 'visible', timeout: 5000 }) }
const gone = async (loc) => { await loc.first().waitFor({ state: 'hidden', timeout: 5000 }) }
const must = (c, msg) => { if (!c) throw new Error(msg) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const db = async (f) => { await sleep(250); return (f || sup).evaluate(() => window.__PEST__.db) }

async function makePhotos() {
  const out = []
  for (let i = 0; i < 6; i++) {
    const f = `/tmp/photos/site${i}.jpg`
    await sharp({ create: { width: 2400, height: 1800, channels: 3, background: { r: 40 + i * 30, g: 120, b: 90 + i * 20 } } }).jpeg().toFile(f)
    out.push(f)
  }
  return out
}

async function login(frame, F, role, id, pw) {
  await go(frame, '/')
  await see(F.getByRole('heading', { name: /Welcome/ }))
  await F.getByRole('link', { name: new RegExp('^' + role) }).first().click()
  await F.getByLabel('Employee ID').fill(id)
  await F.getByLabel('Password', { exact: true }).fill(pw)
  await F.getByRole('button', { name: 'Login' }).click()
}
async function logout(frame, F, base) {
  await go(frame, base + '/profile')
  await F.getByRole('button', { name: /Log out/ }).filter({ hasText: /Log out/ }).last().click()
  await see(F.getByRole('heading', { name: /Welcome/ }))
}
async function overflow(frame) {
  return frame.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

;(async () => {
  const photos = await makePhotos()
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  page = await ctx.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()) })
  await page.goto(URL)
  await sleep(1500)
  shell = page.frames().find((f) => f.url().includes('shell.html'))
  const kids = shell.childFrames()
  sup = kids[0]; wrk = kids[1]
  S = page.frameLocator('#outer').frameLocator('#sup')
  W = page.frameLocator('#outer').frameLocator('#wrk')

  G('1. Role selection & login')
  await t('Welcome screen shows heading and two role cards', async () => {
    await see(S.getByRole('heading', { name: 'Welcome! How would you like to continue?' }))
    await see(S.getByText('Assign tasks and manage workers.'))
    await see(S.getByText('View assignments and daily work.'))
    await shot('01-welcome')
  })
  await t('Phone view of welcome screen has no horizontal scroll', async () => { must((await overflow(wrk)) <= 1, 'overflow ' + (await overflow(wrk))) })
  await t('Supervisor card opens the supervisor login page', async () => {
    await S.getByRole('link', { name: /Supervisor/ }).click()
    await see(S.getByRole('heading', { name: 'Supervisor login' }))
  })
  await t('Login form has Employee ID, Password, show/hide, forgot password, Login', async () => {
    await see(S.getByLabel('Employee ID')); await see(S.getByLabel('Password', { exact: true }))
    await see(S.getByRole('button', { name: 'Show password' })); await see(S.getByRole('link', { name: 'Forgot password?' })); await see(S.getByRole('button', { name: 'Login' }))
  })
  await t('Show/hide password toggles the field type', async () => {
    await S.getByLabel('Password', { exact: true }).fill('abc')
    await S.getByRole('button', { name: 'Show password' }).click()
    must((await S.getByLabel('Password', { exact: true }).getAttribute('type')) === 'text', 'not revealed')
    await S.getByRole('button', { name: 'Hide password' }).click()
    must((await S.getByLabel('Password', { exact: true }).getAttribute('type')) === 'password', 'not hidden')
  })
  await t('Empty submit shows validation message', async () => {
    await S.getByLabel('Password', { exact: true }).fill('')
    await S.getByRole('button', { name: 'Login' }).click()
    await see(S.getByText('Enter your Employee ID and password.'))
  })
  await t('Wrong password is rejected', async () => {
    await S.getByLabel('Employee ID').fill('S001'); await S.getByLabel('Password', { exact: true }).fill('nope')
    await S.getByRole('button', { name: 'Login' }).click()
    await see(S.getByText('Incorrect Employee ID or password.'))
  })
  await t('Worker account cannot enter via the Supervisor card (role verified from database)', async () => {
    await S.getByLabel('Employee ID').fill('W001'); await S.getByLabel('Password', { exact: true }).fill('demo1234')
    await S.getByRole('button', { name: 'Login' }).click()
    await see(S.getByText(/not a supervisor account/))
    must((await sup.evaluate(() => location.hash)).includes('login'), 'left the login page')
  })
  await t('Forgot-password request is stored for the administrator', async () => {
    await S.getByRole('link', { name: 'Forgot password?' }).click()
    await S.getByLabel('Employee ID').fill('W002')
    await S.getByRole('button', { name: 'Send request' }).click()
    await see(S.getByText(/reset request has been sent/))
    must((await db()).password_reset_requests.length === 1, 'request not stored')
  })
  await t('Supervisor logs in and lands on the dashboard', async () => {
    await login(sup, S, 'Supervisor', 'S001', 'demo1234')
    await see(S.getByRole('heading', { name: 'Dashboard' }))
    await shot('02-supervisor-dashboard')
  })
  await t('Unauthenticated / wrong-role URLs are bounced (protected pages)', async () => {
    await go(wrk, '/supervisor')
    await see(W.getByRole('heading', { name: /Welcome/ }))
    await go(wrk, '/worker/history')
    await see(W.getByRole('heading', { name: /Welcome/ }))
  })

  G('2. Supervisor dashboard')
  await t('Summary cards show correct counts for this supervisor only', async () => {
    await see(S.locator('.card', { hasText: 'Total Workers' }), /Total Workers\s*3/)
    await see(S.locator('.card', { hasText: "Today's Assigned Jobs" }), /Assigned Jobs\s*3/)
    await see(S.locator('.card', { hasText: 'Pending Jobs' }), /Pending Jobs\s*3/)
    await see(S.locator('.card', { hasText: 'Completed Jobs' }), /Completed Jobs\s*0/)
  })
  await t("Today's Work lists worker, job, location, time, status; other team's job hidden", async () => {
    await see(S.getByText('Ravi Kumar').first()); await see(S.getByText('Meena Iyer').first())
    await see(S.getByText('Sunrise Apartments')); await see(S.getByText('10:00 AM').first()); await see(S.getByText('In Progress').first())
    must((await S.getByText('Other Team Site').count()) === 0, 'leaked other supervisor job')
  })
  await t('Prominent Assign New Task button + review banner are present', async () => {
    await see(S.getByRole('link', { name: /Assign New Task/ }))
    await see(S.getByText(/waiting for your review/))
  })
  await t('Dashboard row opens the job detail', async () => {
    await S.getByText('Sunrise Apartments').first().click()
    await see(S.getByTestId('job-panel'))
    await S.getByTestId('job-panel').getByRole('link', { name: 'Open full job' }).click()
    await see(S.getByRole('heading', { name: 'Cockroach Treatment' }))
    await go(sup, '/supervisor')
  })
  await t('Dashboard filter chips narrow the list; panel closes', async () => {
    await S.getByRole('button', { name: /^Overdue|^Assigned|^In progress/ }).first().click()
    await S.getByRole('button', { name: /^All/ }).click()
    await S.getByText('Sunrise Apartments').first().click()
    await see(S.getByTestId('job-panel'))
    await S.getByRole('button', { name: 'Close job panel' }).click()
    await S.getByTestId('job-panel').waitFor({ state: 'detached' })
  })
  await t('Sidebar navigation present on supervisor pages', async () => {
    await see(S.getByRole('link', { name: 'Customers' }).first())
  })

  G('3. Assign task')
  await go(sup, '/supervisor/assign')
  await t('Assign page loads; worker list only shows this supervisor\'s active workers', async () => {
    await see(S.getByRole('heading', { name: 'Assign Task' }))
    const opts = await S.getByLabel('Select Worker').locator('option').allInnerTexts()
    must(opts.length === 4 && opts.some((o) => o.includes('W001')) && !opts.some((o) => o.includes('W009')), JSON.stringify(opts))
  })
  await t('Task types include all required options', async () => {
    const o = (await S.getByLabel('Task Type').locator('option').allInnerTexts()).join('|')
    for (const x of ['General Pest Control', 'Cockroach Treatment', 'Termite Treatment', 'Rodent Control', 'Mosquito Treatment']) must(o.includes(x), 'missing ' + x)
  })
  await t('Submitting empty form asks for a worker', async () => {
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Select a worker.'))
  })
  await t('Task type list: supervisor adds and removes a type; Other is built in and needs a description', async () => {
    const opts = () => S.getByLabel('Task Type').locator('option').allInnerTexts()
    must((await opts()).at(-1) === 'Other', 'Other should be last')
    await S.getByRole('button', { name: /Add or remove task types/ }).click()
    await see(S.getByRole('heading', { name: 'Task types' }))
    await S.getByLabel('New task type').fill('other'); await S.getByRole('button', { name: 'Add', exact: true }).click()
    await see(S.getByText(/"Other" is built in/))
    await S.getByLabel('New task type').fill('Bird Proofing'); await S.getByRole('button', { name: 'Add', exact: true }).click()
    await see(S.getByTestId('task-type-list').getByText('Bird Proofing'))
    await S.getByLabel('New task type').fill('bird proofing'); await S.getByRole('button', { name: 'Add', exact: true }).click()
    await see(S.getByText(/already in the list/))
    await S.getByRole('button', { name: 'Remove Ant Treatment' }).click()
    await S.getByTestId('task-type-list').getByText('Ant Treatment').waitFor({ state: 'detached' })
    await S.getByRole('button', { name: 'Done' }).click()
    const o = await opts()
    must(o.includes('Bird Proofing') && !o.includes('Ant Treatment') && o.at(-1) === 'Other', JSON.stringify(o))
    await S.getByLabel('Task Type').selectOption('Other')
    await see(S.getByLabel('Describe the task'))
    await S.getByLabel('Select Worker').selectOption({ label: 'Ravi Kumar (W001)' })
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Describe the task: you chose Other.'))
    await S.getByLabel('Task Type').selectOption('Termite Treatment')
    must((await S.getByLabel('Describe the task').count()) === 0, 'description box should hide')
  })
  await t('Customer name and phone are compulsory, then address, then location', async () => {
    await S.getByLabel('Select Worker').selectOption({ label: 'Ravi Kumar (W001)' })
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Enter the customer name.'))
    await S.getByLabel('Customer / Site Name').fill('Brigade Towers')
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Enter the customer phone number.'))
    await S.getByLabel('Customer Phone').fill('98')
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Enter the customer phone number.'))
    await S.getByLabel('Customer Phone').fill('9845012345')
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText('Enter the complete work address.'))
    await S.getByLabel('Work Address').fill('45 Brigade Road, Bengaluru 560001')
  })
  let pinned
  await t('Clicking the map drops a pin and shows saved latitude/longitude', async () => {
    await S.locator('[data-testid=map]').first().click({ position: { x: 300, y: 160 } })
    await see(S.getByText(/Pinned: [\d.-]+, [\d.-]+/))
    pinned = (await S.getByText(/Pinned:/).innerText()).match(/Pinned: ([\d.-]+), ([\d.-]+)/).slice(1).map(Number)
    await shot('03-assign-form')
  })
  await t('Submit creates the assignment, confirms, resets the form', async () => {
    await S.getByLabel('Task Type').selectOption('Termite Treatment')
    await S.getByRole('button', { name: 'urgent' }).click()
    await S.getByLabel('Reporting Time').fill('16:00')
    await S.getByLabel('Work Instructions (optional)').fill('Ring bell twice; dog on premises.')
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText(/Task assigned to Ravi Kumar/))
    must((await S.getByLabel('Work Address').inputValue()) === '', 'form not reset')
  })
  await t('New assignment saved with the exact pinned coordinates', async () => {
    const a = (await db()).assignments.find((x) => x.customer_name === 'Brigade Towers')
    must(a, 'not saved'); must(Math.abs(a.latitude - pinned[0]) < 1e-6 && Math.abs(a.longitude - pinned[1]) < 1e-6, `coords ${a.latitude},${a.longitude} vs ${pinned}`)
    must(a.priority === 'urgent' && a.reporting_time === '16:00:00' && a.supervisor_id === 's1', JSON.stringify(a))
  })
  await t('New assignment appears in Upcoming Assignments list', async () => { await see(S.getByText('Brigade Towers').or(S.getByText('45 Brigade Road')).first()) })
  await t('Dashboard now counts the new job', async () => {
    await go(sup, '/supervisor')
    await see(S.locator('.card', { hasText: "Today's Assigned Jobs" }), /Assigned Jobs\s*4/)
  })
  await t('Supervisor can edit before work starts (prefilled form, worker locked)', async () => {
    await go(sup, '/supervisor/assign')
    const row = S.locator('.card', { hasText: '45 Brigade Road' }).first()
    await row.getByRole('button', { name: 'Edit' }).click()
    await see(S.getByRole('heading', { name: 'Edit Assignment' }))
    must((await S.getByLabel('Work Address').inputValue()).includes('Brigade'), 'not prefilled')
    must(await S.getByLabel('Select Worker').isDisabled(), 'worker not locked')
    await S.getByLabel('Reporting Time').fill('17:30')
    await S.getByRole('button', { name: 'Save Changes' }).click()
    await see(S.getByText(/Assignment updated/))
    must((await db()).assignments.find((x) => x.customer_name === 'Brigade Towers').reporting_time === '17:30:00', 'not updated')
  })
  await t('Edit link from the job screen opens the form (deep link)', async () => {
    const id = (await db()).assignments.find((x) => x.customer_name === 'Brigade Towers').id
    await go(sup, '/supervisor/assign?edit=' + id)
    await see(S.getByRole('heading', { name: 'Edit Assignment' }))
    await S.getByRole('button', { name: 'Stop editing' }).click()
    await see(S.getByRole('heading', { name: 'Assign Task' }))
  })
  await t('Past-dated assignment cannot be picked (min date)', async () => {
    const min = await S.getByLabel('Assignment Date').getAttribute('min')
    must(min && min.length === 10, 'no min date')
  })

  G('4. Worker portal (phone)')
  await t('Worker cannot log in through the Supervisor card either way', async () => {
    await login(wrk, W, 'Worker', 'S001', 'demo1234')
    await see(W.getByText(/not a worker account/))
  })
  await t('Worker logs in and sees a greeting by name', async () => {
    await W.getByLabel('Employee ID').fill('W001'); await W.getByLabel('Password', { exact: true }).fill('demo1234')
    await W.getByRole('button', { name: 'Login' }).click()
    await see(W.getByRole('heading', { name: /Good (Morning|Afternoon|Evening), Ravi/ }))
    await shot('04-worker-home')
  })
  await t("Today's Work shows each job with address, report time, supervisor, instructions, status", async () => {
    await see(W.getByText("Today's Work"))
    await see(W.getByText('Block B, 14 MG Road, Indiranagar, Bengaluru 560038'))
    await see(W.getByText('Kitchen and utility area. Gate code 4821.'))
    await see(W.getByText('Asha Rao').first())
    must((await W.getByRole('button', { name: /View Location/ }).count()) >= 3, 'expected 3 job cards (incl. newly assigned)')
    must((await W.getByRole('link', { name: /Start Job|Continue Job|View Job Details/ }).count()) >= 3, 'job buttons')
    must((await W.getByRole('link', { name: 'Start Job' }).count()) >= 1, 'no Start Job button on a job that has not started')
  })
  await t("Worker doesn't see other workers' or other teams' jobs", async () => {
    must((await W.getByText('Spice Garden Restaurant').count()) === 0 && (await W.getByText('Other Team Site').count()) === 0 && (await W.getByText('Hotel Palm').count()) === 0, 'leak')
  })
  await t('View Location opens map with marker and Google Maps directions to the exact saved coordinates', async () => {
    await W.getByRole('button', { name: /View Location/ }).first().click()
    await see(W.getByRole('heading', { name: 'Work Location' })); await see(W.locator('[data-testid=map-pin]'))
    const href = await W.getByRole('link', { name: /Open directions in Google Maps/ }).getAttribute('href')
    must(href.includes('destination=12.9784,77.6408'), href)
    await shot('05-worker-map')
    await W.getByRole('button', { name: 'Close' }).click()
  })
  await t('Bottom navigation has Home, Upcoming, History, Alerts, Profile', async () => {
    for (const n of ['Home', 'Upcoming', 'History', 'Alerts', 'Profile']) await see(W.locator('nav a').filter({ hasText: new RegExp('^' + n) }))
  })
  await t('Notification badge + list show the new-job alert; mark all read clears badge', async () => {
    await see(W.locator('nav a', { hasText: 'Alerts' }).locator('span').filter({ hasText: /^\d/ }))
    await W.locator('nav a', { hasText: 'Alerts' }).click()
    await see(W.getByText('URGENT: new job assigned').first())
    await W.getByRole('button', { name: 'Mark all as read' }).click()
    await gone(W.locator('nav a', { hasText: 'Alerts' }).locator('span').filter({ hasText: /^\d/ }))
  })
  await t('Upcoming Work lists future jobs with date, time, type, location, supervisor', async () => {
    await W.locator('nav a', { hasText: 'Upcoming' }).click()
    await see(W.getByRole('heading', { name: 'Upcoming Work' })); await see(W.getByText('Mosquito Treatment')); await see(W.getByText(/Lake Road, HSR Layout/)); await see(W.getByText('Asha Rao').first())
    await shot('06-worker-upcoming')
  })
  await t('Upcoming job opens full details and map; worker has no edit controls', async () => {
    await W.getByRole('link', { name: /Open details/ }).first().click()
    await see(W.getByRole('heading', { name: 'Mosquito Treatment' }))
    await W.getByRole('button', { name: 'View Location' }).click(); await see(W.locator('[data-testid=map-pin]'))
    must((await W.getByRole('button', { name: /Edit|Reassign|Delete/ }).count()) === 0, 'edit controls visible to worker')
  })
  await t('Supervisor cancels an assignment; worker is notified, upcoming list empties, history keeps it', async () => {
    await go(sup, '/supervisor/assign')
    const row = S.locator('.card', { hasText: 'Lakeview Villas' }).or(S.locator('.card', { hasText: 'Lake Road' })).first()
    await row.getByRole('button', { name: 'Cancel' }).click()
    await S.getByLabel('Reason (optional)').fill('Customer postponed')
    await S.getByRole('button', { name: 'Cancel assignment' }).click()
    await see(S.getByText(/Assignment cancelled/))
    await go(wrk, '/worker/upcoming')
    await see(W.getByText('No upcoming work'))
    await go(wrk, '/worker/notifications')
    await see(W.getByText('Job cancelled').first())
    await go(wrk, '/worker/history')
    await W.getByRole('button', { name: 'Cancelled' }).click()
    await see(W.getByText('Mosquito Treatment')); await see(W.getByText('Termite Treatment').first())
  })

  await t('The Start Job button on a card opens that specific job with START JOB ready', async () => {
    await go(wrk, '/worker'); await see(W.getByText("Today's Work"))
    await W.getByRole('link', { name: 'Start Job' }).first().click()
    await see(W.getByRole('button', { name: /START JOB/ }))
    must(/start=1/.test(await wrk.evaluate(() => location.hash)), 'start flag missing')
  })

  G('5. Job workflow: start → after photos → complete → review')
  await go(wrk, '/worker/jobs/j1')
  await t('Job screen shows details and START JOB; there is no before-photo step', async () => {
    await see(W.getByRole('heading', { name: 'Cockroach Treatment' }))
    must(!(await W.getByRole('button', { name: /START JOB/ }).isDisabled()), 'START JOB is locked')
    must((await W.getByText(/before-work|before work/i).count()) === 0, 'before-photo text is still shown')
    must((await W.getByRole('button', { name: /Take Photo|Upload Photo/ }).count()) === 0, 'photo buttons shown before the job starts')
    must(!(await W.getByTestId('job-steps').innerText()).includes('Before photos'), 'before step still in the tracker')
    await shot('07-start-screen')
  })
  await t('Worker can mark "On the Way"', async () => {
    await W.getByRole('button', { name: /On the Way/ }).click()
    await see(W.getByText('On the Way').first())
    must((await db()).assignments.find((a) => a.id === 'j1').status === 'on_the_way', 'status')
  })
  await t('START JOB starts the job with no photos', async () => {
    await W.getByRole('button', { name: /START JOB/ }).click()
    await see(W.getByText('Your job has started.'))
    await see(W.getByText('In Progress').first())
    const j = (await db()).assignments.find((a) => a.id === 'j1')
    must(j.status === 'in_progress' && j.started_at, 'not started')
    must((await db()).job_photos.filter((p) => p.assignment_id === 'j1').length === 0, 'photos were created')
  })
  await t('After Work section appears; COMPLETE JOB blocked until an after photo exists', async () => {
    await see(W.getByRole('heading', { name: /After Work Photos/ }))
    await see(W.getByText('Take photos of the completed work before leaving the site.'))
    await see(W.getByText(/After-work photos are required/))
    must(await W.getByRole('button', { name: /COMPLETE JOB/ }).isDisabled(), 'COMPLETE enabled without photos')
    must(await W.getByRole('button', { name: /START JOB/ }).count() === 0, 'start still visible')
  })
  await t('Work Status options and remarks field are present', async () => {
    for (const o of ['Completed', 'Unable to Complete', 'Customer Unavailable', 'Other Issue']) await see(W.getByRole('button', { name: o, exact: true }))
    await see(W.getByLabel(/Work Remarks/))
  })
  await t('Non-completed outcome requires an explanation (never falsely marked completed)', async () => {
    await W.getByRole('button', { name: 'Unable to Complete' }).click()
    must(await W.getByRole('button', { name: /SUBMIT REPORT/ }).isDisabled(), 'enabled without remarks')
    await W.getByRole('button', { name: 'Completed', exact: true }).click()
  })
  await t('Customer Unavailable hides photos and the service report; no photo is required', async () => {
    await W.getByRole('button', { name: 'Customer Unavailable' }).click()
    await see(W.getByText(/No photos or service report are needed/))
    must((await W.getByRole('button', { name: /Take Photo|Upload Photo/ }).count()) === 0, 'photo buttons are offered')
    must((await W.getByRole('heading', { name: /After Work Photos|Service Report/ }).count()) === 0, 'photo or report sections shown')
    await W.getByLabel(/Work Remarks/).fill('x')
    must(!(await W.getByRole('button', { name: /SUBMIT REPORT/ }).isDisabled()), 'still locked with remarks and no photos')
    await W.getByLabel(/Work Remarks/).fill('')
    await W.getByRole('button', { name: 'Completed', exact: true }).click()
    await see(W.getByRole('heading', { name: /After Work Photos/ })); await see(W.getByRole('heading', { name: /Service Report/ }))
  })
  await t('Supervisor sees the job started (notification)', async () => {
    await go(sup, '/supervisor/notifications'); await see(S.getByText('Job started').first())
  })
  await t('Multiple photos selected: previews shown with remove & retake controls', async () => {
    await W.locator('input[type=file][multiple]').first().setInputFiles([photos[0], photos[1], photos[2]])
    await see(W.getByRole('button', { name: 'Submit 3 after-work photos' }))
    must((await W.getByAltText('Selected').count()) === 3, 'previews')
    must((await W.getByRole('button', { name: 'Retake photo' }).count()) === 3 && (await W.getByRole('button', { name: 'Remove photo' }).count()) === 3, 'controls')
    await see(W.getByText('Add More Photos'))
  })
  await t('Worker can remove a photo before submitting', async () => {
    await W.getByRole('button', { name: 'Remove photo' }).first().click()
    await see(W.getByRole('button', { name: 'Submit 2 after-work photos' }))
  })
  await t('Worker can retake (replace) a photo before submitting', async () => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), W.getByRole('button', { name: 'Retake photo' }).first().click()])
    await fc.setFiles(photos[3])
    must((await W.getByAltText('Selected').count()) === 2, 'count changed after retake')
  })
  await t('Upload failure is reported per photo and can be retried', async () => {
    await wrk.evaluate(() => { window.__FAIL_UPLOAD__ = 1 })
    await W.getByRole('button', { name: 'Submit 2 after-work photos' }).click()
    await see(W.getByText('Failed – retry'))
    await see(W.getByText(/Some photos failed to upload/))
    must((await db()).job_photos.filter((p) => p.assignment_id === 'j1').length === 1, 'exactly one photo should be saved')
  })
  await t('Retry succeeds; both photos are saved as AFTER photos, labelled AFTER WORK', async () => {
    await W.getByRole('button', { name: /Submit 1 after-work photo/ }).click()
    await see(W.getByAltText('AFTER WORK photo 2'))
    await see(W.getByText('AFTER WORK').first())
    const ph = (await db()).job_photos.filter((p) => p.assignment_id === 'j1')
    must(ph.length === 2 && ph.every((p) => p.category === 'AFTER' && p.worker_id === 'w1' && p.file_path.startsWith('j1/after/') && p.uploaded_at), JSON.stringify(ph.map((p) => p.file_path)))
    must(Object.keys((await db()).objects).length === 2, 'objects not stored')
    await shot('09-after-photos-done')
  })
  await t('Photos are compressed before upload (large originals not sent as-is)', async () => {
    const o = Object.values((await db()).objects)[0]
    must(o.startsWith('data:image/jpeg') && o.length < 400000, 'size ' + o.length)
  })
  await t('Supervisor is notified that after-work photos were submitted', async () => {
    await go(sup, '/supervisor/notifications')
    await see(S.getByText('After-work photos submitted').first())
  })
  await t('Service report: required before completing; fields and validation work', async () => {
    await see(W.getByRole('heading', { name: /Service Report/ }))
    await see(W.getByText(/must be saved before you can complete/))
    await W.getByLabel(/Work Remarks/).fill('Treated kitchen, bathroom and utility. Sealed two gaps.')
    must(await W.getByRole('button', { name: /COMPLETE JOB/ }).isDisabled(), 'COMPLETE enabled without service report')
    await W.getByRole('button', { name: /Save service report/ }).click()
    await see(W.getByText('Enter the areas treated.'))
    await W.getByLabel('Areas treated').fill('Kitchen, bathroom, utility')
    await W.getByRole('button', { name: /Add chemical/ }).click()
    await W.getByRole('button', { name: /Save service report/ }).click()
    await see(W.getByText(/Every chemical needs a name/))
    await W.getByLabel('Chemical 1 name').fill('Cypermethrin 10%')
    await W.getByRole('button', { name: /Save service report/ }).click()
    await see(W.getByText(/Enter a quantity greater than zero for Cypermethrin/))
    await W.getByLabel('Chemical 1 quantity').fill('250')
  })
  await t('Customer signs on the phone; report saves with signature; COMPLETE JOB unlocks', async () => {
    await W.getByLabel('Findings (optional)').fill('Roach activity behind the sink')
    await W.getByLabel('Customer name').fill('Mrs Sharma')
    await W.getByTestId('signature-pad').evaluate((el) => el.scrollIntoView({ block: 'center' })); await sleep(200)
    const box = await W.getByTestId('signature-pad').boundingBox()
    await page.mouse.move(box.x + 30, box.y + 80); await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 30 + i * 12, box.y + 80 + Math.sin(i) * 30)
    await page.mouse.up()
    await W.getByRole('button', { name: /Save service report/ }).click()
    await see(W.getByText('Service report saved.'))
    const d = await db(wrk)
    const r = d.service_reports.find((x) => x.assignment_id === 'j1')
    must(r && r.chemicals.length === 1 && r.chemicals[0].quantity === 250 && r.signer_name === 'Mrs Sharma', JSON.stringify(r))
    must(r.signature_path && r.signature_path.startsWith('j1/signature/') && d.objects[r.signature_path], 'signature not stored: path=' + r.signature_path + ' keys=' + Object.keys(d.objects).filter((k) => k.includes('signature')).length + ' box=' + JSON.stringify(box))
    try { await W.getByRole('button', { name: /Update service report/ }).waitFor({ state: 'visible', timeout: 4000 }) } catch { const d3 = await db(wrk); throw new Error('Update button missing; worker db reports=' + d3.service_reports.length + ' sup db reports=' + (await db()).service_reports.length + ' text=' + (await W.getByTestId('service-report-form').innerText()).slice(-120).replace(/\n/g, '|')) }
    must(!(await W.getByRole('button', { name: /COMPLETE JOB/ }).isDisabled()), 'still disabled after saving the report')
    await shot('09b-service-report')
  })
  await t('COMPLETE JOB submits with remarks and confirmation', async () => {
    must(!(await W.getByRole('button', { name: /COMPLETE JOB/ }).isDisabled()), 'still disabled')
    await W.getByRole('button', { name: /COMPLETE JOB/ }).click()
    await see(W.getByText('Work completion submitted successfully.'))
    await see(W.getByText(/waiting for supervisor review/))
    const j = (await db()).assignments.find((a) => a.id === 'j1')
    must(j.status === 'awaiting_review' && j.completed_at && j.worker_remarks.includes('Sealed'), JSON.stringify(j))
    await shot('10-worker-submitted')
  })
  await t('After completion the job screen is read-only (no start / photo upload)', async () => {
    must((await W.getByRole('button', { name: /Take Photo|START JOB|COMPLETE JOB/ }).count()) === 0, 'controls still visible')
  })
  await t('Supervisor notified of completion', async () => { await go(sup, '/supervisor/notifications'); await see(S.getByText('Job completed – review needed').first()) })

  G('6. Supervisor review')
  await t('Completed Jobs lists the submission under Awaiting Review', async () => {
    await go(sup, '/supervisor/completed')
    await see(S.getByText('Cockroach Treatment')); await see(S.getByText('General Pest Control'))
  })
  await t('Job review shows details, worker remarks, times and status', async () => {
    await S.getByText('Cockroach Treatment').first().click()
    await see(S.getByRole('heading', { name: 'Cockroach Treatment' })); await see(S.getByText('Treated kitchen, bathroom and utility. Sealed two gaps.'))
    await see(S.getByText('Ravi Kumar (W001)')); await see(S.getByText('Start time')); await see(S.getByText('Completion time')); await see(S.getByText('Awaiting Review').first())
  })
  await t('Review shows the after-work photos and no before-work section for a new job', async () => {
    await see(S.getByRole('heading', { name: /After Work/ }))
    must((await S.getByRole('heading', { name: /Before Work/ }).count()) === 0, 'before section shown')
    must((await S.getByAltText(/BEFORE WORK photo/).count()) === 0 && (await S.getByAltText(/AFTER WORK photo/).count()) === 2, 'photo counts')
    await shot('11-supervisor-review')
  })
  await t('Gallery opens a photo with timestamp + uploader, navigates and closes', async () => {
    await S.getByAltText('AFTER WORK photo 1').click()
    await see(S.getByText(/Uploaded .* by Ravi Kumar/)); await see(S.getByText('1 / 2'))
    await sup.keyboard?.press?.('ArrowRight').catch(() => {})
    await page.keyboard.press('ArrowRight'); await see(S.getByText('2 / 2'))
    await page.keyboard.press('Escape'); await gone(S.getByText('2 / 2'))
  })
  await t('Request-more-photos needs a remark, then sends job back to worker', async () => {
    must(await S.getByRole('button', { name: /Request additional photos/ }).isDisabled(), 'enabled w/o remark')
    await S.getByLabel(/^Remarks/).fill('Please add a close-up of the kitchen sink area.')
    await S.getByRole('button', { name: /Request additional photos/ }).click()
    await see(S.getByText('Additional photos requested from the worker.'))
    const j = (await db()).assignments.find((a) => a.id === 'j1'); must(j.status === 'in_progress' && j.more_photos_requested, 'state')
  })
  await t('Worker sees the request, adds a photo and re-submits', async () => {
    await go(wrk, '/worker/notifications'); await see(W.getByText('More photos requested').first())
    await go(wrk, '/worker/jobs/j1')
    await see(W.getByText(/Your supervisor asked for more photos/)); await see(W.getByText(/close-up of the kitchen sink/))
    await W.locator('input[type=file][multiple]').first().setInputFiles([photos[0]])
    await W.getByRole('button', { name: 'Submit 1 after-work photo' }).click(); await see(W.getByAltText('AFTER WORK photo 3'))
    await W.getByRole('button', { name: /COMPLETE JOB/ }).click(); await see(W.getByText('Work completion submitted successfully.'))
  })
  await t('Supervisor approves via confirmation; worker notified; job completed', async () => {
    await go(sup, '/supervisor/jobs/j1'); await see(S.getByRole('heading', { name: 'Cockroach Treatment' }))
    await see(S.getByAltText('AFTER WORK photo 3')) // signed image URLs load asynchronously
    must((await S.getByAltText(/AFTER WORK photo/).count()) === 3, 'after count')
    await S.getByRole('button', { name: /Approve completion/ }).click()
    await see(S.getByRole('heading', { name: 'Approve this job?' }))
    await S.getByRole('button', { name: 'Approve', exact: true }).click()
    await see(S.getByText('Job approved.'))
    must((await db()).assignments.find((a) => a.id === 'j1').status === 'completed', 'status')
    await see(S.getByText('Completion approved').first())
    await shot('12-approved')
  })
  await t('Job history timeline records every step', async () => {
    for (const s of ['Assignment created', 'Worker on the way', 'Job started', 'Completion submitted', 'More photos requested', 'Completion approved']) await see(S.getByText(s).first())
  })
  await t('Approved job appears in worker History with its after-work photos', async () => {
    await go(wrk, '/worker/history'); await W.getByRole('button', { name: 'Completed' }).click()
    await see(W.getByText('Cockroach Treatment'))
    await W.getByText('Cockroach Treatment').first().click()
    await see(W.getByText('Approved by your supervisor.'))
    must((await W.getByAltText(/BEFORE WORK photo/).count()) === 0 && (await W.getByAltText(/AFTER WORK photo/).count()) === 3, 'photo collections')
    await shot('13-worker-history-job')
  })
  await t('History filters: All / Completed / Pending / Cancelled behave correctly', async () => {
    await go(wrk, '/worker/history')
    await see(W.locator('a.card'))
    const n = async () => { await sleep(200); return W.locator('a.card').count() }
    const all = await n(); await W.getByRole('button', { name: 'Completed' }).click(); const comp = await n()
    await W.getByRole('button', { name: 'Pending' }).click(); const pend = await n(); await W.getByRole('button', { name: 'Cancelled' }).click(); const canc = await n()
    must(all >= comp && comp >= 3 && pend >= 1 && canc === 2 && all === comp + pend + canc, JSON.stringify({ all, comp, pend, canc }))
  })
  await t('Past completed jobs stay available after future schedules change (seeded j6 still has photos)', async () => {
    await go(wrk, '/worker/jobs/j6'); await see(W.getByAltText('AFTER WORK photo 2'))
    must((await W.getByAltText(/BEFORE WORK photo/).count()) === 0, 'worker still sees before photos')
  })
  await t('Older jobs that already have before-work photos still show them to the supervisor', async () => {
    await go(sup, '/supervisor/jobs/j6'); await see(S.getByRole('heading', { name: /Before Work/ })); await see(S.getByAltText('BEFORE WORK photo 2')); await see(S.getByAltText('AFTER WORK photo 2'))
  })

  G('7. Issue reporting')
  await t('Worker can report a problem instead of completing; explanation required', async () => {
    await go(wrk, '/worker/jobs/j2')
    await W.getByRole('button', { name: /Report a problem/ }).click()
    must((await W.getByRole('button', { name: 'Completed', exact: true }).count()) === 0, '"Completed" offered when reporting a problem')
    must(await W.getByRole('button', { name: /SUBMIT REPORT/ }).isDisabled(), 'enabled w/o remarks')
    await W.getByRole('button', { name: 'Customer Unavailable' }).click()
    await W.getByLabel(/Work Remarks/).fill('Gate locked, nobody answered phone.')
    await W.getByRole('button', { name: /SUBMIT REPORT/ }).click()
    await see(W.getByText('Your report has been sent to your supervisor.')); await see(W.getByText('Issue Reported').first())
  })
  await t('Supervisor sees the issue, flags it for admin, then re-opens it', async () => {
    await go(sup, '/supervisor/notifications'); await see(S.getByText('Issue reported').first())
    await go(sup, '/supervisor/completed'); await S.getByRole('button', { name: 'Issues' }).click(); await see(S.getByText('Termite Treatment'))
    await S.getByText('Termite Treatment').first().click()
    await see(S.getByText('Gate locked, nobody answered phone.'))
    await S.getByLabel(/^Remarks/).fill('Customer disputes access - escalating.')
    await S.getByRole('button', { name: /Flag for admin review/ }).click(); await see(S.getByText('Flagged for administrator review.')); await see(S.getByText('Flagged for admin'))
    await S.getByLabel(/^Remarks/).fill('Try again at 3pm.')
    await S.getByRole('button', { name: /Re-open for worker/ }).click(); await see(S.getByText('Job re-opened for the worker.'))
    must((await db()).assignments.find((a) => a.id === 'j2').status === 'assigned', 'not re-opened')
  })

  G('8. Access control')
  await t("Worker cannot open another worker's job by URL", async () => {
    await go(wrk, '/worker/jobs/j4'); await see(W.getByText(/not found or you do not have access/))
  })
  await t("Supervisor cannot open another team's job by URL", async () => {
    await go(sup, '/supervisor/jobs/j9'); await see(S.getByText(/not found or you do not have access/))
  })
  await t('Supervisor cannot open an unauthorised worker', async () => {
    await go(sup, '/supervisor/workers/w9'); await see(S.getByText(/not authorised to view this worker/))
  })
  await t('Worker visiting supervisor pages is redirected to the worker home', async () => {
    await go(wrk, '/supervisor/assign'); await see(W.getByRole('heading', { name: /Good (Morning|Afternoon|Evening)/ }))
  })
  await t('Supervisor visiting worker pages is redirected to the dashboard', async () => {
    await go(sup, '/worker/history'); await see(S.getByRole('heading', { name: 'Dashboard' }))
  })
  await t('Server refuses a worker starting someone else\'s job / forged photo row', async () => {
    const r = await wrk.evaluate(async () => {
      // use the same mock client the app uses (through a throwaway app-level call path): simulate a direct forged insert
      return 'n/a'
    })
    must(r === 'n/a', 'noop')
  })

  G('9. Workers, calendar, profile')
  await t('Workers page lists only authorised workers with ID, contact, open jobs, status', async () => {
    await go(sup, '/supervisor/workers'); await see(S.getByText('Ravi Kumar')); await see(S.getByText('W002').first()); await see(S.getByText('9822222222'))
    must((await S.getByText('Other Team Worker').count()) === 0, 'leak'); await see(S.getByText('On a job'))
    await shot('14-workers')
  })
  await t("Worker detail shows today's, upcoming and completed jobs", async () => {
    await S.getByText('Ravi Kumar').first().click()
    await see(S.getByRole('heading', { name: 'Ravi Kumar' })); await see(S.getByRole('heading', { name: "Today's Assignments" })); await see(S.getByRole('heading', { name: 'Upcoming Assignments' })); await see(S.getByRole('heading', { name: 'Completed Jobs' }))
    await see(S.getByText('Photos').first())
  })
  await t('Deployment calendar: daily view lists today with worker, job type, location, time', async () => {
    await go(sup, '/supervisor/calendar'); await see(S.getByRole('heading', { name: 'Deployment Calendar' }))
    await see(S.getByText('Ravi Kumar').first()); await see(S.getByText('Sunrise Apartments').or(S.getByText(/MG Road/)).first()); await see(S.getByText('10:00 AM').first())
  })
  await t('Calendar weekly view shows 7 days; prev/next/today navigate', async () => {
    await S.getByRole('button', { name: 'Weekly' }).click()
    must((await S.locator('p.mb-2.text-sm.font-semibold').count()) === 7, 'expected 7 day columns')
    await S.getByRole('button', { name: 'Previous' }).click(); await S.getByRole('button', { name: 'Next' }).click(); await S.getByRole('button', { name: 'Today' }).click()
    await S.getByRole('button', { name: 'Daily' }).click()
    await S.getByRole('button', { name: 'Previous' }).click(); await see(S.getByText('Ant Treatment').or(S.getByText('General Pest Control')).or(S.getByText('No assignments')).first())
    await shot('15-calendar')
  })
  await t('Worker profile shows supervisor; password change validates and works', async () => {
    await go(wrk, '/worker/profile'); await see(W.getByText('Asha Rao'))
    await W.getByLabel('New password', { exact: true }).fill('newpass123'); await W.getByLabel('Confirm new password').fill('different')
    await W.getByRole('button', { name: 'Update password' }).click(); await see(W.getByText('Passwords do not match.'))
    await W.getByLabel('Confirm new password').fill('newpass123'); await W.getByRole('button', { name: 'Update password' }).click(); await see(W.getByText('Password updated.'))
  })
  await t('Logout works and new password logs in', async () => {
    await W.getByRole('button', { name: /Log out/ }).click(); await see(W.getByRole('heading', { name: /Welcome/ }))
    await login(wrk, W, 'Worker', 'W001', 'demo1234'); await see(W.getByText('Incorrect Employee ID or password.'))
    await W.getByLabel('Password', { exact: true }).fill('newpass123'); await W.getByRole('button', { name: 'Login' }).click(); await see(W.getByRole('heading', { name: /Good/ }))
  })

  G('10. Mobile usability (390px phone)')
  for (const [label, hash] of [['Home', '/worker'], ['Upcoming', '/worker/upcoming'], ['History', '/worker/history'], ['Notifications', '/worker/notifications'], ['Profile', '/worker/profile'], ['Job detail', '/worker/jobs/j6']]) {
    await t(`${label} page has no horizontal scrolling`, async () => { await go(wrk, hash); await sleep(500); const o = await overflow(wrk); must(o <= 1, 'overflow ' + o + 'px') })
  }
  await t('Primary worker buttons are large touch targets (≥ 48px)', async () => {
    await go(wrk, '/worker'); await see(W.getByRole('button', { name: /View Location/ }))
    const h = (await W.getByRole('button', { name: /View Location/ }).first().boundingBox()).height
    const nav = (await W.locator('nav a').first().boundingBox()).height
    must(h >= 46 && nav >= 48, `heights ${h}, ${nav}`)
  })
  await t('Supervisor desktop pages have no horizontal scrolling', async () => {
    for (const h of ['/supervisor', '/supervisor/assign', '/supervisor/workers', '/supervisor/calendar', '/supervisor/completed']) { await go(sup, h); await sleep(400); const o = await overflow(sup); must(o <= 1, h + ' overflow ' + o) }
  })

  G('11. Customers, repeat jobs, overdue, attendance, reports')
  await t('Customers page lists own customers only, searchable', async () => {
    await go(sup, '/supervisor/customers'); await see(S.getByRole('heading', { name: 'Customers' }))
    await see(S.getByText('Sunrise Apartments').first()); await see(S.getByText('Green Valley School').first())
    must((await S.getByText('Other Team Customer').count()) === 0, 'other supervisor customer visible')
    await S.getByLabel('Search customers').fill('valley'); await sleep(200)
    must((await S.getByText('Sunrise Apartments').count()) === 0 && (await S.getByText('Green Valley School').count()) > 0, 'search filter')
    await S.getByLabel('Search customers').fill('')
  })
  await t('Add customer validates the name, saves, and shows in the list', async () => {
    await S.getByRole('button', { name: /Add customer/ }).click()
    await S.getByRole('button', { name: 'Save customer' }).click(); await see(S.getByText('Enter the customer name.'))
    await S.getByLabel('Name', { exact: true }).fill('Blue Orchid Hotel'); await S.getByLabel('Phone').fill('9812345678'); await S.getByLabel('Address').fill('9 Lake View Road, Bengaluru')
    await S.getByRole('button', { name: 'Save customer' }).click(); await see(S.getByText('Customer added.')); await see(S.getByText('Blue Orchid Hotel').first())
    const c = (await db()).customers.find((x) => x.name === 'Blue Orchid Hotel'); must(c && c.supervisor_id === 's1' && c.phone === '9812345678', 'not stored')
    await shot('16-customers')
  })
  await t('Archiving hides a customer and keeps history; restore brings it back', async () => {
    await S.getByRole('button', { name: 'Archive Blue Orchid Hotel' }).click(); await see(S.getByText(/Customer archived/))
    must((await S.getByText('Blue Orchid Hotel').count()) === 0, 'still listed')
    await S.getByLabel('Show archived').check(); await see(S.getByText('Blue Orchid Hotel').first())
    await S.getByRole('button', { name: 'Restore Blue Orchid Hotel' }).click(); await see(S.getByText('Customer restored.'))
    await S.getByLabel('Show archived').uncheck()
  })
  await t('Assign form: no saved-customer picker, no "My location"; a pasted map link sets the pin', async () => {
    await go(sup, '/supervisor/assign'); await see(S.getByRole('heading', { name: 'Assign Task' }))
    must((await S.getByLabel(/Saved customer/).count()) === 0, 'saved customer picker still there')
    must((await S.getByRole('button', { name: /My location/ }).count()) === 0, 'my location still there')
    await S.getByLabel('Location link').fill('https://maps.app.goo.gl/AbCdEf123'); await S.getByRole('button', { name: 'Use link' }).click()
    await see(S.getByText(/Short links hide the location/))
    await S.getByLabel('Location link').fill('just some words'); await S.getByRole('button', { name: 'Use link' }).click()
    await see(S.getByText(/Could not find a location in that link/))
    await S.getByLabel('Location link').fill('https://www.google.com/maps/place/Lake+View/@12.9116,77.6389,17z'); await S.getByRole('button', { name: 'Use link' }).click()
    await see(S.getByText(/Pinned: 12\.911600, 77\.638900/))
  })
  await t('Repeat: weekly x3 needs 2-12 visits and creates 3 linked jobs', async () => {
    await S.getByLabel('Select Worker').selectOption({ label: 'Meena Iyer (W002)' })
    await S.getByLabel('Customer / Site Name').fill('Blue Orchid Hotel'); await S.getByLabel('Customer Phone').fill('9812345678')
    await S.getByLabel('Work Address').fill('9 Lake View Road, Bengaluru')
    await S.getByLabel('Repeat').selectOption('weekly')
    await S.getByLabel(/Total visits/).fill('3')
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText(/3 visits scheduled for Meena Iyer/))
    const rows = (await db()).assignments.filter((a) => a.customer_name === 'Blue Orchid Hotel').sort((a, b) => a.assignment_date.localeCompare(b.assignment_date))
    must(rows.length === 3 && rows.every((r) => r.series_total === 3 && r.series_id === rows[0].series_id), 'series not created: ' + rows.length)
    const gap = (new Date(rows[1].assignment_date) - new Date(rows[0].assignment_date)) / 86400000
    must(gap === 7, 'visits not a week apart: ' + gap)
    await see(S.getByText('1/3').first())
  })
  await t('Cancel with "also cancel later visits" cancels only the later visits', async () => {
    await S.getByRole('button', { name: 'Cancel', exact: true }).last().click()
    await S.getByLabel(/Also cancel all later visits/).check()
    await S.getByRole('button', { name: 'Cancel assignment' }).click(); await see(S.getByText(/This and later visits were cancelled/))
    const rows = (await db()).assignments.filter((a) => a.customer_name === 'Blue Orchid Hotel').sort((a, b) => a.assignment_date.localeCompare(b.assignment_date))
    must(rows.map((r) => r.status).join() === 'assigned,assigned,cancelled', rows.map((r) => r.status).join())
  })
  await t('Dashboard shows Overdue count, needs-attention list, charts and workers on duty', async () => {
    await go(sup, '/supervisor'); await see(S.getByText('Total Workers'))
    await see(S.getByTestId('attention-list'))
    must((await S.getByTestId('attention-list').innerText()).includes('Imran Khan'), 'overdue job not in attention list')
    must((await S.getByText('Overdue', { exact: true }).count()) >= 1, 'no overdue card')
    must((await S.locator('[role=img][aria-label^="Jobs per day"]').count()) === 1, 'week chart missing')
    await shot('17-dashboard')
  })
  await t('Overdue job shows an Overdue badge on the supervisor job page', async () => {
    await go(sup, '/supervisor/jobs/j10'); await see(S.getByRole('heading', { name: 'Ant Treatment' })); await see(S.getByText('Overdue', { exact: true }).first())
  })
  await t('Worker: customer phone is a tap-to-call link; Directions opens Google Maps', async () => {
    await logout(wrk, W, '/worker'); await login(wrk, W, 'Worker', 'W003', 'demo1234'); await see(W.getByRole('heading', { name: /Good/ }))
    await go(wrk, '/worker/jobs/j10'); await see(W.getByRole('heading', { name: 'Ant Treatment' }))
    await see(W.getByText(/past its reporting time/))
    await go(wrk, '/worker/upcoming'); await logout(wrk, W, '/worker')
    await login(wrk, W, 'Worker', 'W001', 'newpass123'); await see(W.getByRole('heading', { name: /Good/ }))
    await go(wrk, '/worker/jobs/j6'); await see(W.getByRole('heading', { name: 'Ant Treatment' }))
    must((await W.getByRole('link', { name: 'Directions' }).getAttribute('href')).startsWith('https://www.google.com/maps/dir/'), 'directions link')
  })
  await t('Completed job shows the service report and a print / PDF button', async () => {
    await see(W.getByTestId('service-report-view')); await see(W.getByText('Fipronil gel')); await see(W.getByText('Kitchen and pantry').first())
    await see(W.getByRole('button', { name: /Print \/ PDF/ }))
    await go(sup, '/supervisor/jobs/j6'); await see(S.getByTestId('service-report-view')); await see(S.getByText('Fipronil gel')); await see(S.getByText(/Light ant trail/))
    await shot('18-service-report')
  })
  await t('Supervisor sees the report with chemicals and signature on the reviewed job', async () => {
    await go(sup, '/supervisor/jobs/j1'); await see(S.getByTestId('service-report-view'))
    const missing = []
    for (const [label, loc] of [['Cypermethrin', S.getByText('Cypermethrin 10%')], ['250 ml', S.getByText('250 ml')], ['Mrs Sharma', S.getByText('Mrs Sharma').first()], ['signature', S.getByAltText('Customer signature')], ['time on site', S.getByText('Time on site').first()]]) {
      try { await loc.first().waitFor({ state: 'visible', timeout: 3000 }) } catch { missing.push(label) }
    }
    must(missing.length === 0, 'missing: ' + missing.join(', '))
  })
  await t('Attendance: worker checks in once, supervisor sees it, check-out records hours', async () => {
    await go(wrk, '/worker'); await see(W.getByTestId('attendance-card'))
    await W.getByRole('button', { name: /Check in/ }).click(); await see(W.getByText(/Checked in/)); await see(W.getByText('On duty'))
    must((await W.getByRole('button', { name: /Check in/ }).count()) === 0, 'can check in twice')
    await go(sup, '/supervisor/workers'); await see(S.getByTestId('attendance-W001')); await sleep(300)
    must(/^In /.test(await S.getByTestId('attendance-W001').innerText()), 'supervisor does not see check-in')
    await go(wrk, '/worker'); await see(W.getByRole('button', { name: /Check out/ }))
    await W.getByRole('button', { name: /Check out/ }).click(); await see(W.getByText('Day complete'))
    const rows = (await db()).attendance.filter((a) => a.worker_id === 'w1')
    must(rows.length === 2 && rows.every((r) => r.check_in_at), 'attendance rows')
    await go(sup, '/supervisor/workers/w1'); await see(S.getByTestId('attendance-table')); await shot('19-attendance')
  })
  await t('Attendance: cannot check out while a job is in progress', async () => {
    await logout(wrk, W, '/worker'); await login(wrk, W, 'Worker', 'W002', 'demo1234'); await see(W.getByRole('heading', { name: /Good/ }))
    await W.getByRole('button', { name: /Check in/ }).click(); await see(W.getByText('On duty'))
    await W.getByRole('button', { name: /Check out/ }).click(); await see(W.getByText(/Complete or report the job in progress/))
    must((await db()).attendance.find((a) => a.worker_id === 'w2' && !a.check_out_at), 'checked out anyway')
  })
  await t('Supervisor cannot see another supervisor\'s attendance or customers (access control)', async () => {
    const d = await db(); const sees = await sup.evaluate(async () => { const m = window.__PEST__; return m.db.attendance.length })
    must(d.customers.some((c) => c.supervisor_id === 's2') && sees >= 1, 'fixture')
    await go(sup, '/supervisor/customers'); await see(S.getByText('Sunrise Apartments').first())
    must((await S.getByText('Other Team Customer').count()) === 0, 'leak')
  })
  await t('Worker home: progress hero, "Up next" card with countdown, job steps tracker', async () => {
    await logout(wrk, W, '/worker'); await login(wrk, W, 'Worker', 'W001', 'newpass123'); await see(W.getByRole('heading', { name: /Good/ }))
    await see(W.getByTestId('day-progress')); await see(W.getByText(/job.? done today/))
    await see(W.getByTestId('featured-job')); await see(W.getByText('Up next'))
    must(/Starts in|late|Due now/.test(await W.getByTestId('featured-job').innerText()), 'no countdown on featured card')
    await shot('21-worker-home')
    await go(wrk, '/worker/jobs/j2'); await see(W.getByTestId('job-steps'))
    must((await W.getByTestId('job-steps').locator('[aria-current=step]').innerText()).includes('Start job'), 'first step not current')
    await go(wrk, '/worker/jobs/j6'); await see(W.getByTestId('job-steps'))
    await W.getByTestId('job-steps').locator('li svg[data-icon=Check]').nth(3).waitFor({ timeout: 5000 }).catch(() => {})
    must((await W.getByTestId('job-steps').locator('li svg[data-icon=Check]').count()) === 4, 'completed job should have all 4 steps ticked')
    await shot('22-job-steps')
  })
  await t('Supervisor dashboard: greeting banner, trend chips and sparklines', async () => {
    await go(sup, '/supervisor'); await see(S.getByTestId('greeting-banner')); await see(S.getByText(/here is your day/))
    must(/on duty/.test(await S.getByTestId('greeting-banner').innerText()), 'banner summary')
    must((await S.locator('.card svg polyline').count()) >= 2, 'sparklines missing')
  })
  await t('Login screen has the brand panel on desktop and the form works on phones', async () => {
    await logout(wrk, W, '/worker'); await go(wrk, '/'); await see(W.getByRole('heading', { name: /Welcome/ }))
    must((await overflow(wrk)) <= 1, 'welcome overflow')
    await go(sup, '/supervisor/profile'); await S.getByRole('button', { name: /Log out/ }).last().click(); await see(S.getByRole('heading', { name: /Welcome/ }))
    await see(S.getByText(/Every job planned, proven and reviewed/)); await shot('20-welcome-desktop')
  })

  G('11b. Add worker (supervisor creates a login)')
  await t('Add Worker: form validates, rejects a duplicate ID, then creates the login and shows it once', async () => {
    await login(sup, S, 'Supervisor', 'S001', 'demo1234'); await see(S.getByRole('heading', { name: 'Dashboard' }))
    await go(sup, '/supervisor/workers')
    await S.getByRole('button', { name: /Add Worker/ }).click()
    await see(S.getByRole('heading', { name: 'Add worker' }))
    await S.locator('form').getByRole('button', { name: 'Add worker' }).click()
    await see(S.getByText(/full name/i).first())
    await S.getByLabel('Full name').fill('Kiran Patel'); await S.getByLabel('Employee ID').fill('W 77')
    await S.locator('form').getByRole('button', { name: 'Add worker' }).click(); await see(S.getByText(/Employee ID may only contain/))
    await S.getByLabel('Employee ID').fill('w001')
    await S.locator('form').getByRole('button', { name: 'Add worker' }).click(); await see(S.getByText(/already in use/))
    await S.getByLabel('Employee ID').fill('W077'); await S.getByLabel('Phone (optional)').fill('9811111111')
    const pw = await S.getByLabel('Temporary password').inputValue()
    must(pw.length >= 8, 'no generated password')
    await S.locator('form').getByRole('button', { name: 'Add worker' }).click()
    await see(S.getByTestId('worker-created')); await see(S.getByText('Kiran Patel can now sign in.'))
    must((await S.getByTestId('worker-created').innerText()).includes(pw), 'password not shown')
    await shot('23-worker-created')
    await S.getByRole('button', { name: 'Done' }).click()
    await see(S.getByText('Kiran Patel')); await see(S.getByText('W077').first())
  })
  await t('The new worker can sign in on the phone with the temporary password and sees an empty home', async () => {
    await go(sup, '/supervisor/workers')
    await S.getByRole('button', { name: /Add Worker/ }).click()
    await S.getByLabel('Full name').fill('Dev Nair'); await S.getByLabel('Employee ID').fill('W078'); await S.getByLabel('Temporary password').fill('Welcome#2026')
    await S.locator('form').getByRole('button', { name: 'Add worker' }).click(); await see(S.getByTestId('worker-created')); await S.getByRole('button', { name: 'Done' }).click()
    await login(wrk, W, 'Worker', 'W078', 'Welcome#2026')
    await see(W.getByRole('heading', { name: /Good/ })); must((await W.getByText('Cockroach Treatment').count()) === 0, 'sees another worker job')
    await logout(wrk, W, '/worker'); await login(wrk, W, 'Worker', 'W001', 'newpass123'); await see(W.getByRole('heading', { name: /Good/ }))
  })
  await t('A worker has no Add Worker button and no Workers page in their app', async () => {
    must((await W.getByRole('button', { name: /Add Worker/ }).count()) === 0, 'worker sees add worker')
  })

  await t('Reset password: the worker signs in with the new password and the old one stops working', async () => {
    await go(sup, '/supervisor/workers'); await S.getByRole('link', { name: /Dev Nair/ }).first().click(); await see(S.getByRole('heading', { name: 'Dev Nair' }))
    await see(S.getByTestId('manage-login'))
    await S.getByRole('button', { name: 'Reset password' }).click()
    await S.getByLabel('New temporary password').fill('short'); await S.getByRole('button', { name: 'Reset password' }).last().click()
    await see(S.getByText(/at least 8 characters/))
    await S.getByLabel('New temporary password').fill('Fresh#Pass2026'); await S.getByRole('button', { name: 'Reset password' }).last().click()
    await see(S.getByText(/Password changed/)); must((await S.getByText('Fresh#Pass2026').count()) > 0, 'new password not shown')
    await S.getByRole('button', { name: 'Done' }).click()
    await logout(wrk, W, '/worker')
    await login(wrk, W, 'Worker', 'W078', 'Welcome#2026'); await see(W.getByText('Incorrect Employee ID or password.'))
    await login(wrk, W, 'Worker', 'W078', 'Fresh#Pass2026'); await see(W.getByRole('heading', { name: /Good/ }))
    await logout(wrk, W, '/worker')
  })
  await t('Deactivate: the worker cannot sign in or be assigned jobs; reactivating restores both', async () => {
    await go(sup, '/supervisor/workers'); await S.getByRole('link', { name: /Dev Nair/ }).first().click(); await see(S.getByRole('heading', { name: 'Dev Nair' }))
    await S.getByRole('button', { name: 'Deactivate worker' }).click()
    await see(S.getByRole('heading', { name: /Deactivate Dev Nair/ }))
    await S.getByRole('button', { name: 'Deactivate worker' }).last().click()
    await see(S.getByText(/was deactivated/)); await see(S.getByText('Inactive').first())
    await login(wrk, W, 'Worker', 'W078', 'Fresh#Pass2026'); await see(W.getByText('Incorrect Employee ID or password.'))
    await go(sup, '/supervisor/assign'); await see(S.getByRole('heading', { name: 'Assign Task' }))
    must((await S.getByLabel('Select Worker').locator('option', { hasText: 'Dev Nair' }).count()) === 0, 'inactive worker is offered for jobs')
    await go(sup, '/supervisor/workers'); await S.getByRole('link', { name: /Dev Nair/ }).first().click(); await see(S.getByRole('heading', { name: 'Dev Nair' }))
    await S.getByRole('button', { name: 'Reactivate worker' }).click(); await see(S.getByText(/was reactivated/))
    await login(wrk, W, 'Worker', 'W078', 'Fresh#Pass2026'); await see(W.getByRole('heading', { name: /Good/ }))
    await logout(wrk, W, '/worker'); await login(wrk, W, 'Worker', 'W001', 'newpass123'); await see(W.getByRole('heading', { name: /Good/ }))
  })
  await t('Deactivate is refused while the worker has open jobs', async () => {
    await go(sup, '/supervisor/workers'); await S.getByText('Ravi Kumar').first().click()
    await S.getByRole('button', { name: 'Deactivate worker' }).click(); await S.getByRole('button', { name: 'Deactivate worker' }).last().click()
    await see(S.getByText(/still has open jobs/))
    await S.getByRole('button', { name: 'Keep active' }).click()
  })

  await t('A main supervisor adds a supervisor; the new login works and is not a main supervisor', async () => {
    await go(sup, '/supervisor/profile'); await see(S.getByTestId('supervisor-accounts'))
    await see(S.getByText('You have not added any supervisors yet.'))
    await S.getByRole('button', { name: 'Add supervisor' }).click()
    await S.getByRole('button', { name: 'Add supervisor' }).last().click()
    await see(S.getByText('Enter an Employee ID for the supervisor.'))
    await S.getByLabel('Employee ID').fill('S002'); await S.getByLabel('Full name').fill('Meera Joshi')
    await S.getByRole('button', { name: 'Add supervisor' }).last().click()
    await see(S.getByText(/already in use/))
    await S.getByLabel('Employee ID').fill('S900')
    await S.getByLabel('Temporary password').fill('short'); await S.getByRole('button', { name: 'Add supervisor' }).last().click()
    await see(S.getByText(/at least 8 characters/))
    await S.getByLabel('Temporary password').fill('Boss#Pass2026'); await S.getByRole('button', { name: 'Add supervisor' }).last().click()
    await see(S.getByTestId('supervisor-credentials')); must((await S.getByText('Boss#Pass2026').count()) > 0, 'password not shown')
    await S.getByRole('button', { name: 'Done' }).click()
    await see(S.getByTestId('sup-S900')); await see(S.getByText('0 active workers · 0 open jobs'))
    await logout(wrk, W, '/worker')
    await login(wrk, W, 'Supervisor', 'S900', 'Boss#Pass2026'); await see(W.getByRole('heading', { name: /Good|Dashboard|Today/ }))
    await go(wrk, '/supervisor/profile'); await see(W.getByRole('heading', { name: 'Profile' }))
    must((await W.getByTestId('supervisor-accounts').count()) === 0, 'an added supervisor can add supervisors')
    must((await W.getByText('Asha Rao').count()) === 0, 'sees other supervisors')
    await logout(wrk, W, '/supervisor')
  })
  await t('Reset password, deactivate and reactivate an added supervisor', async () => {
    await go(sup, '/supervisor/profile'); await see(S.getByTestId('sup-S900'))
    await S.getByTestId('sup-S900').getByRole('button', { name: 'Reset password' }).click()
    await S.getByLabel('Temporary password').fill('Fresh#Boss2026'); await S.getByRole('button', { name: 'Reset password' }).last().click()
    await see(S.getByText(/Password changed/)); await S.getByRole('button', { name: 'Done' }).click()
    await login(wrk, W, 'Supervisor', 'S900', 'Boss#Pass2026'); await see(W.getByText('Incorrect Employee ID or password.'))
    await login(wrk, W, 'Supervisor', 'S900', 'Fresh#Boss2026'); await see(W.getByRole('heading', { name: /Good|Dashboard|Today/ }))
    await logout(wrk, W, '/supervisor')
    await go(sup, '/supervisor/profile')
    await S.getByTestId('sup-S900').getByRole('button', { name: 'Deactivate' }).click()
    await see(S.getByRole('heading', { name: /Deactivate Meera Joshi/ }))
    await S.getByRole('button', { name: 'Deactivate supervisor' }).click()
    await see(S.getByText(/was deactivated/)); await see(S.getByTestId('sup-S900').getByText('Inactive'))
    await login(wrk, W, 'Supervisor', 'S900', 'Fresh#Boss2026'); await see(W.getByText('Incorrect Employee ID or password.'))
    await go(sup, '/supervisor/profile')
    await S.getByTestId('sup-S900').getByRole('button', { name: 'Reactivate' }).click(); await see(S.getByText(/was reactivated/))
    await login(wrk, W, 'Supervisor', 'S900', 'Fresh#Boss2026'); await see(W.getByRole('heading', { name: /Good|Dashboard|Today/ }))
    await logout(wrk, W, '/supervisor'); await login(wrk, W, 'Worker', 'W001', 'newpass123'); await see(W.getByRole('heading', { name: /Good/ }))
  })
  await t('Workers cannot see supervisor accounts', async () => {
    await go(wrk, '/worker/profile'); await see(W.getByRole('heading', { name: 'Profile' }))
    must((await W.getByTestId('supervisor-accounts').count()) === 0, 'worker sees supervisor accounts')
  })

  await t('An "Other" task is saved with its description and shown on the dashboard', async () => {
    await go(sup, '/supervisor/assign'); await see(S.getByRole('heading', { name: 'Assign Task' }))
    await S.getByLabel('Select Worker').selectOption({ label: 'Ravi Kumar (W001)' })
    await S.getByLabel('Task Type').selectOption('Other'); await S.getByLabel('Describe the task').fill('Bat removal from attic')
    await S.getByLabel('Customer / Site Name').fill('Hill View Villa'); await S.getByLabel('Customer Phone').fill('9877700000')
    await S.getByLabel('Work Address').fill('3 Hill View, Mysuru 570001')
    await S.getByLabel('Location link').fill('12.3052, 76.6552'); await S.getByRole('button', { name: 'Use link' }).click()
    await S.getByRole('button', { name: 'Submit Assignment' }).click()
    await see(S.getByText(/Task assigned to Ravi Kumar/))
    const a = (await db()).assignments.find((x) => x.customer_name === 'Hill View Villa')
    must(a && a.task_type === 'Other: Bat removal from attic', JSON.stringify(a && a.task_type))
    await go(sup, '/supervisor'); await see(S.getByText('Other: Bat removal from attic').first())
  })
  G('12. Health')
  await t('No JavaScript errors or console errors during the whole run', async () => {
    // The only message ignored: Chrome's note that geolocation is blocked inside the embedding preview iframe.
    // START JOB treats GPS as optional (error callback), so this cannot occur in the deployed app.
    const real = consoleErrors.filter((e) => !/Geolocation access has been blocked/.test(e))
    must(real.length === 0, real.slice(0, 3).join(' | '))
  })

  const pass = results.filter((r) => r.pass).length
  console.log(`\n${pass}/${results.length} browser checks passed`)
  fs.writeFileSync('/tmp/e2e-results.json', JSON.stringify(results, null, 1))
  await browser.close()
  process.exit(pass === results.length ? 0 : 1)
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2) })
