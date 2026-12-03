// Loads the bare app at several screen widths and reports any page that scrolls sideways (and the elements that cause it).
const { createRequire } = require('node:module')
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const { chromium } = createRequire(TOOLS + '/')('playwright')
const URL = process.env.URL || 'http://localhost:8765/index.html'
const WIDTHS = (process.env.WIDTHS || '320,360,390,430,600,768,844,900,1024,1280').split(',').map(Number)
const FONT = process.env.FONT_PCT // e.g. 150 simulates the phone's large-text setting
const SUP = ['/supervisor', '/supervisor/assign', '/supervisor/calendar', '/supervisor/completed', '/supervisor/customers', '/supervisor/workers', '/supervisor/workers/w1', '/supervisor/jobs/j1', '/supervisor/jobs/j6', '/supervisor/notifications', '/supervisor/profile']
const WRK = ['/worker', '/worker/upcoming', '/worker/history', '/worker/jobs/j2', '/worker/jobs/j6', '/worker/notifications', '/worker/profile']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function login(page, role, id, pw) {
  await page.goto(URL + '#/'); await page.evaluate(() => { location.hash = '#/' }); await sleep(500)
  await page.getByRole('link', { name: new RegExp('^' + role) }).first().click()
  await page.getByLabel('Employee ID').fill(id); await page.getByLabel('Password', { exact: true }).fill(pw)
  await page.getByRole('button', { name: 'Login' }).click(); await sleep(900)
}
async function measure(page) {
  return page.evaluate(() => {
    const de = document.documentElement
    const over = de.scrollWidth - de.clientWidth
    const bad = []
    if (over > 1) {
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.right > de.clientWidth + 1 && getComputedStyle(el).position !== 'fixed') bad.push((el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 3).join('.')).slice(0, 80) + ' right=' + Math.round(r.right))
      }
    }
    return { over, bad: bad.slice(0, 4) }
  })
}
;(async () => {
  const browser = await chromium.launch()
  let problems = 0
  for (const [role, id, pw, routes] of [['Supervisor', 'S001', 'demo1234', SUP], ['Worker', 'W001', 'demo1234', WRK]]) {
    for (const w of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 } })
      const page = await ctx.newPage()
      await login(page, role, id, pw)
      if (FONT) await page.addStyleTag({ content: `html{font-size:${FONT}% !important}` })
      for (const r of routes) {
        await page.evaluate((h) => { location.hash = '#' + h }, r); await sleep(450)
        const m = await measure(page)
        if (m.over > 1) { problems++; console.log(`OVERFLOW ${role} ${w}px ${r}: +${m.over}px`, m.bad.join(' | ')) }
      }
      await ctx.close()
    }
  }
  await browser.close()
  console.log(problems ? `${problems} page/width combinations scroll sideways` : 'No sideways scrolling at any tested width')
  process.exit(problems ? 1 : 0)
})()
