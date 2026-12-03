import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rpc, signedUrls } from '../lib/api'
import { compressImage, newPhotoPath, uploadPhoto } from '../lib/photos'
import { fmtDateTime } from '../lib/format'
import { errMsg, useAsync } from '../lib/hooks'
import type { Category, JobPhoto } from '../lib/types'
import { useToast } from './ui'

/* ------------------------------------------------------------------ */
/* Gallery of already-submitted photos (read only, signed URLs)        */
/* ------------------------------------------------------------------ */
export function PhotoGallery({ photos, category, emptyText }: { photos: JobPhoto[]; category: Category; emptyText?: string }) {
  const [open, setOpen] = useState<number | null>(null)
  const key = photos.map((p) => p.id).join(',')
  const { data: urls, loading } = useAsync(() => signedUrls(photos.map((p) => p.file_path)), [key])
  const label = category === 'BEFORE' ? 'BEFORE WORK' : 'AFTER WORK'

  useEffect(() => {
    if (open === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : Math.min(photos.length - 1, i + 1)))
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : Math.max(0, i - 1)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, photos.length])

  if (!photos.length) {
    return <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-muted">{emptyText ?? 'No photos yet.'}</p>
  }

  const current = open !== null ? photos[open] : null
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, i) => (
          <button key={p.id} onClick={() => setOpen(i)} className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100">
            {urls?.[p.file_path] ? (
              <img src={urls[p.file_path]} alt={`${label} photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
            ) : (
              <div className="flex h-full items-center justify-center text-muted">{loading ? <Loader2 className="h-5 w-5 animate-spin" /> : '—'}</div>
            )}
            <span className="absolute left-1.5 top-1.5 rounded-md bg-deep/80 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white">{label}</span>
          </button>
        ))}
      </div>

      {current && open !== null && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black/90" onClick={() => setOpen(null)}>
          <div className="flex items-center justify-between p-4 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm">
              <span className="mr-2 rounded bg-white/15 px-2 py-0.5 text-xs font-bold tracking-wider">{label}</span>
              {open + 1} / {photos.length}
            </div>
            <button onClick={() => setOpen(null)} className="rounded-lg p-2 hover:bg-white/10" aria-label="Close">
              <X className="h-6 w-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={(e) => e.stopPropagation()}>
            {open > 0 && (
              <button className="absolute left-2 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={() => setOpen(open - 1)} aria-label="Previous">
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}
            {urls?.[current.file_path] ? (
              <img src={urls[current.file_path]} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
            ) : (
              <Loader2 className="h-8 w-8 animate-spin text-white" />
            )}
            {open < photos.length - 1 && (
              <button className="absolute right-2 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={() => setOpen(open + 1)} aria-label="Next">
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>
          <div className="p-4 text-center text-sm text-white/80" onClick={(e) => e.stopPropagation()}>
            Uploaded {fmtDateTime(current.uploaded_at)}
            {current.worker?.full_name ? ` by ${current.worker.full_name}` : ''}
            {current.remarks ? ` — ${current.remarks}` : ''}
          </div>
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Take / pick photos, preview, remove or retake, then upload          */
/* ------------------------------------------------------------------ */
type ItemState = 'ready' | 'uploading' | 'failed'
interface Item {
  id: string
  file: File
  url: string
  progress: number
  state: ItemState
  error?: string
}

export function PhotoCapture({
  assignmentId,
  workerId,
  category,
  onSubmitted,
}: {
  assignmentId: string
  workerId: string
  category: Category
  onSubmitted: () => void
}) {
  const toast = useToast()
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const camRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const retakeRef = useRef<HTMLInputElement>(null)
  const retakeId = useRef<string | null>(null)
  const itemsRef = useRef<Item[]>([])
  itemsRef.current = items

  useEffect(
    () => () => {
      itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url))
    },
    [],
  )

  const patch = (id: string, p: Partial<Item>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...p } : i)))

  const add = (files: FileList | null) => {
    if (!files) return
    const picked = Array.from(files)
    const photos = picked.filter((f) => f.type.startsWith('image/'))
    if (photos.length < picked.length) toast(picked.length === 1 ? 'That file is not a photo. Choose a picture from your camera or gallery.' : `${picked.length - photos.length} file(s) skipped because they are not photos.`, 'error')
    const next: Item[] = photos
      .map((f) => ({ id: crypto.randomUUID(), file: f, url: URL.createObjectURL(f), progress: 0, state: 'ready' as ItemState }))
    setItems((p) => [...p, ...next])
  }

  const remove = (id: string) =>
    setItems((prev) => {
      const it = prev.find((i) => i.id === id)
      if (it) URL.revokeObjectURL(it.url)
      return prev.filter((i) => i.id !== id)
    })

  const retake = (files: FileList | null) => {
    const id = retakeId.current
    retakeId.current = null
    if (!files || !files[0] || !id) return
    const f = files[0]
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i
        URL.revokeObjectURL(i.url)
        return { id: i.id, file: f, url: URL.createObjectURL(f), progress: 0, state: 'ready' as ItemState }
      }),
    )
  }

  const submit = async () => {
    const queue = items.filter((i) => i.state !== 'uploading')
    if (!queue.length) return
    setBusy(true)
    let ok = 0
    for (const it of queue) {
      patch(it.id, { state: 'uploading', progress: 0, error: undefined })
      try {
        const blob = await compressImage(it.file)
        const path = newPhotoPath(assignmentId, category)
        await uploadPhoto(path, blob, (pct) => patch(it.id, { progress: pct }))
        const { error } = await supabase.from('job_photos').insert({ assignment_id: assignmentId, worker_id: workerId, file_path: path, category })
        if (error) throw new Error(error.message)
        ok += 1
        remove(it.id) // now lives in the submitted gallery
      } catch (e) {
        patch(it.id, { state: 'failed', error: errMsg(e) })
      }
    }
    if (ok > 0) {
      try {
        await rpc('worker_photos_submitted', { p_id: assignmentId, p_category: category, p_count: ok })
      } catch {
        /* photos are saved; the supervisor notification is best-effort */
      }
      toast(`${ok} ${category === 'BEFORE' ? 'before-work' : 'after-work'} photo${ok > 1 ? 's' : ''} submitted.`)
      onSubmitted()
    }
    if (ok < queue.length) toast('Some photos failed to upload. Tap Submit to retry them.', 'error')
    setBusy(false)
  }

  const word = category === 'BEFORE' ? 'before-work' : 'after-work'
  const hasItems = items.length > 0

  return (
    <div className="space-y-3">
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <input ref={retakeRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { retake(e.target.files); e.target.value = '' }} />

      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-primary min-h-[52px]" onClick={() => camRef.current?.click()} disabled={busy}>
          <Camera className="h-5 w-5" /> Take Photo
        </button>
        <button type="button" className="btn btn-secondary min-h-[52px]" onClick={() => fileRef.current?.click()} disabled={busy}>
          <Upload className="h-5 w-5" /> Upload Photo
        </button>
      </div>

      {hasItems && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {items.map((i) => (
              <div key={i.id} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
                <img src={i.url} alt="Selected" className="h-full w-full object-cover" />
                {i.state === 'uploading' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-deep/60 text-white">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="mt-1 text-xs font-semibold">{i.progress}%</span>
                    <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/30">
                      <div className="h-full bg-white transition-all" style={{ width: `${i.progress}%` }} />
                    </div>
                  </div>
                )}
                {i.state === 'failed' && (
                  <div className="absolute inset-x-0 bottom-0 bg-bad/90 px-1 py-0.5 text-center text-[10px] font-semibold text-white" title={i.error}>
                    Failed – retry
                  </div>
                )}
                {i.state !== 'uploading' && (
                  <div className="absolute right-1 top-1 flex gap-1">
                    <button
                      type="button"
                      className="rounded-lg bg-white/90 p-1.5 text-ink shadow hover:bg-white"
                      aria-label="Retake photo"
                      onClick={() => {
                        retakeId.current = i.id
                        retakeRef.current?.click()
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className="rounded-lg bg-white/90 p-1.5 text-bad shadow hover:bg-white" aria-label="Remove photo" onClick={() => remove(i.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-xs font-semibold text-muted hover:border-navy hover:text-brand disabled:opacity-50"
            >
              <Plus className="h-5 w-5" /> Add More Photos
            </button>
          </div>
          <button type="button" className="btn btn-success btn-lg" onClick={() => void submit()} disabled={busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
            {busy ? 'Uploading…' : `Submit ${items.length} ${word} photo${items.length > 1 ? 's' : ''}`}
          </button>
        </>
      )}
    </div>
  )
}
