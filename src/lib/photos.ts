import { supabase, SUPABASE_KEY, SUPABASE_URL } from './supabase'
import type { Category } from './types'

/** Resize large phone photos (max 1600px, JPEG) so uploads are fast on mobile data. */
export async function compressImage(file: File, maxSize = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality))
    return blob ?? file
  } catch {
    return file
  }
}

export function newPhotoPath(assignmentId: string, category: Category): string {
  return `${assignmentId}/${category.toLowerCase()}/${crypto.randomUUID()}.jpg`
}

export function newSignaturePath(assignmentId: string): string {
  return `${assignmentId}/signature/${crypto.randomUUID()}.png`
}

/** Upload to the private bucket with progress reporting (supabase-js has no progress callback). */
export async function uploadPhoto(path: string, blob: Blob, onProgress: (pct: number) => void): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Your session expired. Please sign in again.')

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/job-photos/${path}`)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', SUPABASE_KEY)
    xhr.setRequestHeader('Content-Type', blob.type || 'image/jpeg')
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.setRequestHeader('cache-control', 'max-age=3600')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100)
        resolve()
      } else {
        let msg = `Upload failed (${xhr.status})`
        try {
          const j = JSON.parse(xhr.responseText) as { message?: string }
          if (j.message) msg = j.message
        } catch {
          /* ignore */
        }
        reject(new Error(msg))
      }
    }
    xhr.onerror = () => reject(new Error('Network error while uploading. Check your connection and retry.'))
    xhr.send(blob)
  })
}
