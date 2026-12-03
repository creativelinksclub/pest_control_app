// Assembles the preview shell (two app instances on shared demo data + optional test report) into ONE html file.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, '../../dist-preview')
const js = fs.readFileSync(path.join(out, 'app.js'))
const css = fs.readFileSync(path.join(out, 'app.css'), 'utf8')
const reportPath = path.join(out, 'report.json')
const report = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, 'utf8') : 'null'
const b64 = js.toString('base64')

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PestCare Field – interactive preview</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#E9EEF5;color:#172536}
header{background:#10223A;color:#fff;padding:14px 20px;display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between}
header h1{font-size:17px;margin:0;font-weight:600}header p{margin:2px 0 0;font-size:12.5px;opacity:.75}
.creds{font-size:12.5px;background:#ffffff14;border-radius:10px;padding:8px 12px;line-height:1.5}.creds b{color:#fff}
nav{display:flex;gap:6px;padding:12px 20px 0}nav button{border:0;background:#fff;color:#65758B;font:600 13.5px Inter,system-ui,sans-serif;padding:9px 16px;border-radius:10px 10px 0 0;cursor:pointer}
nav button.on{color:#172B4D;box-shadow:0 -2px 0 #172B4D inset}
.btn{border:1px solid #cdd7e3;background:#fff;border-radius:9px;padding:7px 12px;font:600 12.5px Inter,system-ui,sans-serif;cursor:pointer;color:#172B4D}
.panel{background:#fff;margin:0 20px 20px;border-radius:0 12px 12px 12px;padding:16px;border:1px solid #d9e1ec}
.wrap{display:flex;gap:18px;flex-wrap:wrap;justify-content:center;align-items:flex-start}
.desk{flex:1 1 640px;min-width:300px;max-width:1080px}.cap{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#65758B;margin:0 0 8px 4px}
.frame{border:1px solid #cfd8e4;border-radius:12px;overflow:hidden;background:#F6F8FB}
.phone{width:410px;flex:0 0 410px}.phone .frame{border:10px solid #10223A;border-radius:38px}
iframe{display:block;width:100%;border:0;background:#F6F8FB}
.desk iframe{height:780px}.phone iframe{height:760px}
.note{font-size:12.5px;color:#65758B;margin:12px 4px 0}
.sum{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}.pill{border-radius:12px;padding:12px 16px;background:#F6F8FB;border:1px solid #e0e7f0}.pill b{display:block;font-size:24px}.pill span{font-size:12px;color:#65758B}
.grp{margin:18px 0 6px;font-weight:700;font-size:14px}.row{display:flex;gap:8px;font-size:13px;padding:4px 0;border-bottom:1px solid #f0f3f8}.ok{color:#16865B;font-weight:700}.bad{color:#D84B4B;font-weight:700}
.hide{display:none}
</style></head><body>
<header>
  <div><h1>PestCare Field — interactive preview</h1><p>This is the real app code running on a simulated, in-memory backend with demo data. Nothing is saved after you close the page.</p></div>
  <div class="creds">Supervisor <b>S001</b> · Workers <b>W001</b>, <b>W002</b>, <b>W003</b> · password <b>demo1234</b></div>
</header>
<nav><button id="t-live" class="on">Live preview</button><button id="t-report">Test report</button>
<span style="flex:1"></span><button class="btn" id="reset" style="align-self:center;margin-bottom:4px">Reset demo data</button></nav>
<section class="panel" id="live">
  <div class="wrap">
    <div class="desk"><p class="cap">Supervisor — desktop</p><div class="frame"><iframe id="sup" title="Supervisor"></iframe></div></div>
    <div class="phone"><p class="cap">Worker — phone</p><div class="frame"><iframe id="wrk" title="Worker"></iframe></div></div>
  </div>
  <p class="note">Try the full flow: log in as Supervisor and assign a job to Ravi Kumar (W001), then log in as the worker on the phone, open the job, add before photos (any image from your device), start, add after photos, complete — then approve it as the supervisor. Maps are placeholders here; the real app uses OpenStreetMap.</p>
</section>
<section class="panel hide" id="report"></section>
<script>
const B64="${b64}";
const CSS=${JSON.stringify(css)};
const REPORT=${report};
function bytes(b){const bin=atob(b),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u}
const JS=new TextDecoder().decode(bytes(B64));
function doc(){return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+CSS+'</style></head><body><div id="root"></div><scr'+'ipt>'+JS.replace(/<\\/script/gi,'<\\\\/script')+'</scr'+'ipt></body></html>'}
function mount(){const d=doc();for(const id of ['sup','wrk']){const f=document.getElementById(id);f.srcdoc='';setTimeout(()=>{f.srcdoc=d},30)}}
document.getElementById('reset').onclick=()=>mount();
window.addEventListener('message',e=>{const d=e.data;if(!d||d.pest!=='sync')return;for(const id of ['sup','wrk']){const w=document.getElementById(id).contentWindow;if(w&&w!==e.source)w.postMessage(d,'*')}});
mount();
const live=document.getElementById('live'),rep=document.getElementById('report');
function tab(which){live.classList.toggle('hide',which!=='live');rep.classList.toggle('hide',which!=='report');document.getElementById('t-live').classList.toggle('on',which==='live');document.getElementById('t-report').classList.toggle('on',which==='report')}
document.getElementById('t-live').onclick=()=>tab('live');document.getElementById('t-report').onclick=()=>tab('report');
function renderReport(){
  if(!REPORT){rep.innerHTML='<p>No report attached.</p>';return}
  const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  let h='<div class="sum">';
  for(const s of REPORT.summary)h+='<div class="pill"><b class="'+(s.fail?'bad':'ok')+'">'+s.pass+'/'+s.total+'</b><span>'+esc(s.label)+'</span></div>';
  h+='</div>';
  for(const g of REPORT.groups){h+='<div class="grp">'+esc(g.title)+'</div>';for(const t of g.tests)h+='<div class="row"><span class="'+(t.pass?'ok':'bad')+'">'+(t.pass?'✓':'✗')+'</span><span>'+esc(t.name)+(t.pass?'':' — '+esc(t.detail||''))+'</span></div>'}
  if(REPORT.notes){h+='<div class="grp">Notes</div>';for(const n of REPORT.notes)h+='<div class="row"><span>•</span><span>'+esc(n)+'</span></div>'}
  rep.innerHTML=h;
}
renderReport();
</script></body></html>`
fs.writeFileSync(path.join(out, 'shell.html'), html)
console.log('shell.html', (html.length / 1024).toFixed(0), 'KB')
