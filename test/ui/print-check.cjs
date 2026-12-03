// Prints the service report to PDF the way a phone/laptop would: menus must disappear and the report must remain.
const TOOLS = process.env.TOOLS || '/opt/npm-tools/node_modules'
const { chromium } = require(TOOLS + '/playwright')
const URL = process.env.URL || 'http://localhost:8765/index.html'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await page.goto(URL + '#/'); await sleep(500)
  await page.getByRole('link', { name: /^Supervisor/ }).first().click()
  await page.getByLabel('Employee ID').fill('S001'); await page.getByLabel('Password', { exact: true }).fill('demo1234'); await page.getByRole('button', { name: 'Login' }).click(); await sleep(900)
  await page.evaluate(() => { location.hash = '#/supervisor/jobs/j6' }); await sleep(900)
  await page.emulateMedia({ media: 'print' })
  const r = await page.evaluate(() => {
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0
    const aside = document.querySelector('aside')
    const area = document.querySelector('[data-testid=service-report-view]')
    return { sidebarHidden: !vis(aside), reportVisible: vis(area), text: area ? area.innerText.slice(0, 200) : '' }
  })
  const pdf = await page.pdf({ format: 'A4' })
  console.log(JSON.stringify(r), 'pdf bytes:', pdf.length)
  require('fs').writeFileSync('/tmp/report.pdf', pdf)
  let txt = ''
  try { txt = require('child_process').execFileSync('pdftotext', ['/tmp/report.pdf', '-']).toString() } catch {}
  if (txt) { const clean = /Pest Control Service Report/.test(txt) && !/Deployment Calendar|Assign Tasks|Log out/.test(txt); console.log(clean ? 'PDF text: report only, no menus' : 'PDF text contains menus or lacks the report'); if (!clean) { console.log('FAIL print layout'); process.exit(1) } }
  const ok = r.sidebarHidden && r.reportVisible && pdf.length > 5000 && (txt ? /Fipronil/.test(txt) && /Kitchen/.test(txt) : true)
  console.log(ok ? 'PASS print: menus hidden, report present, PDF produced' : 'FAIL print layout')
  await browser.close(); process.exit(ok ? 0 : 1)
})()
