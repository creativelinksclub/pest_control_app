import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Link2, Loader2, Search } from 'lucide-react'
import { isGoogleShortLink, isShortMapLink, parseMapLink } from '../lib/maplink'
import { resolveMapLink } from '../lib/api'
import { markerIcon, TILE_ATTRIBUTION, TILE_URL } from '../lib/leafletIcon'

export interface LatLng {
  lat: number
  lng: number
}

/** Read-only map with a marker at the exact coordinates saved by the supervisor. */
export function MapView({ lat, lng, height = 280 }: { lat: number; lng: number; height?: number }) {
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!el.current) return
    const map = L.map(el.current, { scrollWheelZoom: false }).setView([lat, lng], 16)
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map)
    L.marker([lat, lng], { icon: markerIcon }).addTo(map)
    const t = setTimeout(() => map.invalidateSize(), 150)
    return () => {
      clearTimeout(t)
      map.remove()
    }
  }, [lat, lng])

  return <div ref={el} style={{ height }} className="w-full overflow-hidden rounded-xl border border-slate-200" />
}

const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629] // India

/** Click (or drag the pin) to choose the exact work location. */
export function MapPicker({ value, onChange }: { value: LatLng | null; onChange: (v: LatLng) => void }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const cb = useRef(onChange)
  cb.current = onChange
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const place = (lat: number, lng: number) => {
    const m = map.current
    if (!m) return
    if (!marker.current) {
      const mk = L.marker([lat, lng], { icon: markerIcon, draggable: true }).addTo(m)
      mk.on('dragend', () => {
        const p = mk.getLatLng()
        cb.current({ lat: p.lat, lng: p.lng })
      })
      marker.current = mk
    } else {
      marker.current.setLatLng([lat, lng])
    }
  }

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current).setView(value ? [value.lat, value.lng] : DEFAULT_CENTER, value ? 16 : 5)
    map.current = m
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => {
      place(e.latlng.lat, e.latlng.lng)
      cb.current({ lat: e.latlng.lat, lng: e.latlng.lng })
    })
    if (value) place(value.lat, value.lng)
    const t = setTimeout(() => m.invalidateSize(), 150)
    return () => {
      clearTimeout(t)
      m.remove()
      map.current = null
      marker.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the pin in sync when the value is set from outside (e.g. editing an assignment).
  useEffect(() => {
    if (value) place(value.lat, value.lng)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.lat, value?.lng])

  const jump = (lat: number, lng: number) => {
    place(lat, lng)
    map.current?.setView([lat, lng], 17)
    cb.current({ lat, lng })
  }

  const search = async () => {
    if (!query.trim()) return
    setBusy(true)
    setMsg('')
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`)
      const j = (await r.json()) as { lat: string; lon: string }[]
      if (j.length) jump(parseFloat(j[0].lat), parseFloat(j[0].lon))
      else setMsg('Address not found. Click the map to pin the location manually.')
    } catch {
      setMsg('Search is unavailable right now. Click the map to pin the location.')
    } finally {
      setBusy(false)
    }
  }

  const [link, setLink] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const useLink = async () => {
    setMsg('')
    const text = link.trim()
    if (!text || linkBusy) return
    let p = parseMapLink(text)
    if (!p && isGoogleShortLink(text)) {
      setLinkBusy(true)
      try {
        p = await resolveMapLink(text)
      } catch (e) {
        setMsg(`${e instanceof Error ? e.message : 'Could not open that link.'} You can also paste the full link from the address bar, or drag the pin.`)
        setLinkBusy(false)
        return
      }
      setLinkBusy(false)
    }
    if (p) {
      jump(p.lat, p.lng)
      setLink('')
      setMsg('Pin placed from the link. Check it on the map and drag to fine-tune.')
    } else if (isShortMapLink(text)) {
      setMsg('Short links hide the location. Open the link, then copy the full address-bar link (or the "lat, lng" numbers) and paste that instead.')
    } else {
      setMsg('Could not find a location in that link. Paste a Google Maps, OpenStreetMap or Apple Maps link, or "latitude, longitude".')
    }
  }

  return (
    <div>
      <div className="mb-2 flex flex-col gap-2 sm:flex-row">
        <input
          className="input"
          placeholder="Search an address to find it on the map"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void search()
            }
          }}
        />
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary whitespace-nowrap" onClick={() => void search()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find
          </button>
        </div>
      </div>
      <div className="mb-2 flex flex-col gap-2 sm:flex-row">
        <input
          className="input"
          type="url"
          inputMode="url"
          aria-label="Location link"
          placeholder="Or paste a Google Maps / OpenStreetMap link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              useLink()
            }
          }}
        />
        <button type="button" className="btn btn-secondary whitespace-nowrap" onClick={useLink} disabled={linkBusy}>
          <Link2 className="h-4 w-4" /> {linkBusy ? 'Opening…' : 'Use link'}
        </button>
      </div>
      <div ref={el} style={{ height: 320 }} className="w-full overflow-hidden rounded-xl border border-slate-200" />
      <p className="mt-2 text-xs text-muted">
        {value ? `Pinned: ${value.lat.toFixed(6)}, ${value.lng.toFixed(6)} — drag the pin to fine-tune.` : 'Click the map to drop a pin on the exact work location.'}
      </p>
      {msg && <p className="mt-1 text-xs text-warn">{msg}</p>}
    </div>
  )
}
