import { useState } from 'react'
import { Clock, Loader2, LogIn, LogOut } from 'lucide-react'
import { listAttendance, rpc } from '../lib/api'
import { getGps } from '../lib/geo'
import { errMsg, useAsync } from '../lib/hooks'
import { fmtClock, fmtDuration, todayISO } from '../lib/format'
import { ErrorBox, useToast } from './ui'

/** Worker's daily check-in / check-out card. */
export function AttendanceCard() {
  const toast = useToast()
  const today = todayISO()
  const { data, loading, reload } = useAsync(() => listAttendance({ from: today }), [today])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const row = data?.find((r) => r.work_date === today) ?? null

  const act = async (fn: 'worker_check_in' | 'worker_check_out') => {
    setBusy(true)
    setError('')
    try {
      const gps = await getGps()
      await rpc(fn, { p_date: today, p_lat: gps?.lat ?? null, p_lng: gps?.lng ?? null })
      toast(fn === 'worker_check_in' ? 'Checked in. Have a good day!' : 'Checked out. See you tomorrow!')
      reload()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-4" data-testid="attendance-card">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${row && !row.check_out_at ? 'bg-emerald-50 text-ok' : 'bg-slate-100 text-muted'}`}>
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">{!row ? 'Not checked in' : row.check_out_at ? 'Day complete' : 'On duty'}</p>
            <p className="text-xs text-muted">
              {!row && 'Check in when you start your day'}
              {row && !row.check_out_at && `Since ${fmtClock(row.check_in_at)}`}
              {row?.check_out_at && `${fmtClock(row.check_in_at)} – ${fmtClock(row.check_out_at)} · ${fmtDuration(row.check_in_at, row.check_out_at)}`}
            </p>
          </div>
        </div>
        {!loading && !row && (
          <button className="btn btn-primary whitespace-nowrap" disabled={busy} onClick={() => void act('worker_check_in')}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} Check in
          </button>
        )}
        {row && !row.check_out_at && (
          <button className="btn btn-secondary" disabled={busy} onClick={() => void act('worker_check_out')}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Check out
          </button>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      )}
    </section>
  )
}
