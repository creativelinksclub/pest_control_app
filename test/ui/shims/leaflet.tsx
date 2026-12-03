// Visual stand-in for Leaflet in the preview harness (real app uses Leaflet + OpenStreetMap tiles).
type Handler = (e: any) => void
class Marker {
  latlng: { lat: number; lng: number }
  el: HTMLDivElement
  handlers: Record<string, Handler[]> = {}
  map: LMap | null = null
  constructor(ll: [number, number]) {
    this.latlng = { lat: ll[0], lng: ll[1] }
    this.el = document.createElement('div')
    this.el.setAttribute('data-testid', 'map-pin')
    this.el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);font-size:28px;line-height:1;pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))'
    this.el.textContent = '📍'
  }
  addTo(m: LMap) { this.map = m; m.container.appendChild(this.el); this.place(); return this }
  setLatLng(ll: [number, number]) { this.latlng = { lat: ll[0], lng: ll[1] }; this.place(); return this }
  getLatLng() { return this.latlng }
  on(ev: string, h: Handler) { (this.handlers[ev] ??= []).push(h); return this }
  place() { if (this.map) { const p = this.map.project(this.latlng.lat, this.latlng.lng); this.el.style.left = p.x + 'px'; this.el.style.top = p.y + 'px' } }
}
class LMap {
  container: HTMLDivElement
  center: [number, number] = [20.5937, 78.9629]
  zoom = 5
  handlers: Record<string, Handler[]> = {}
  host: HTMLElement
  constructor(host: HTMLElement) {
    this.host = host
    this.container = document.createElement('div')
    this.container.setAttribute('data-testid', 'map')
    this.container.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;cursor:crosshair;background-color:#dfe8f1;background-image:linear-gradient(#c9d7e6 1px,transparent 1px),linear-gradient(90deg,#c9d7e6 1px,transparent 1px);background-size:40px 40px'
    const label = document.createElement('div')
    label.style.cssText = 'position:absolute;left:8px;bottom:6px;font:11px sans-serif;color:#65758B;background:#ffffffcc;padding:2px 6px;border-radius:6px'
    label.textContent = 'Preview map — the real app shows OpenStreetMap tiles here'
    this.container.appendChild(label)
    host.appendChild(this.container)
    this.container.addEventListener('click', (e) => {
      const r = this.container.getBoundingClientRect()
      const ll = this.unproject(e.clientX - r.left, e.clientY - r.top)
      ;(this.handlers.click ?? []).forEach((h) => h({ latlng: ll }))
    })
  }
  scale() { return (256 * Math.pow(2, this.zoom)) / 360 }
  project(lat: number, lng: number) {
    const w = this.container.clientWidth, h = this.container.clientHeight
    return { x: w / 2 + (lng - this.center[1]) * this.scale(), y: h / 2 - (lat - this.center[0]) * this.scale() }
  }
  unproject(x: number, y: number) {
    const w = this.container.clientWidth, h = this.container.clientHeight
    return { lat: this.center[0] - (y - h / 2) / this.scale(), lng: this.center[1] + (x - w / 2) / this.scale() }
  }
  setView(c: [number, number], z: number) { this.center = c; this.zoom = z; return this }
  on(ev: string, h: Handler) { (this.handlers[ev] ??= []).push(h); return this }
  invalidateSize() { return this }
  remove() { this.container.remove() }
}
const L = {
  map: (el: HTMLElement) => new LMap(el),
  tileLayer: () => ({ addTo: () => undefined }),
  marker: (ll: [number, number]) => new Marker(ll),
  icon: (o: unknown) => o,
}
export default L
