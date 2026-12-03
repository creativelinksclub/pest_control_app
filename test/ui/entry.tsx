// Preview/test entry: the REAL app (src/App.tsx) mounted with the harness stand-ins.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from '../../src/App'
import { AuthProvider } from '../../src/auth/AuthContext'
import { ToastProvider } from '../../src/components/ui'

/** Replaces XMLHttpRequest for storage uploads: stores the photo in memory and reports progress. */
const RealXHR = window.XMLHttpRequest
class FakeUploadXHR {
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  status = 0
  responseText = ''
  private url = ''
  open(_m: string, url: string) { this.url = url }
  setRequestHeader() { /* ignored */ }
  send(blob: Blob) {
    const w = window as any
    const total = blob.size || 1
    let loaded = 0
    const tick = setInterval(() => {
      loaded = Math.min(total, loaded + total / 4)
      this.upload.onprogress?.({ lengthComputable: true, loaded, total })
      if (loaded >= total) {
        clearInterval(tick)
        if (w.__FAIL_UPLOAD__ > 0) {
          w.__FAIL_UPLOAD__ -= 1
          this.status = 500
          this.responseText = JSON.stringify({ message: 'Simulated storage failure' })
          this.onload?.()
          return
        }
        const path = decodeURIComponent(this.url.split('/object/job-photos/')[1] ?? '')
        const fr = new FileReader()
        fr.onload = () => {
          if (w.__PEST__) { w.__PEST__.db.objects[path] = String(fr.result); w.__PEST_COMMIT__?.() }
          this.status = 200
          this.onload?.()
        }
        fr.readAsDataURL(blob)
      }
    }, 80)
  }
}
;(window as any).XMLHttpRequest = function () {
  return new FakeUploadXHR() as unknown as XMLHttpRequest
} as unknown as typeof XMLHttpRequest
void RealXHR

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
