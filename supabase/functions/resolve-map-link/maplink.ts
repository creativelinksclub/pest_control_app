export interface LatLngPoint {
  lat: number
  lng: number
}

const valid = (lat: number, lng: number): LatLngPoint | null =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)'
const PAIR = new RegExp(`${NUM}\\s*,\\s*${NUM}`)

/** Reads coordinates out of a pasted map link (Google Maps, OpenStreetMap, Apple Maps, geo: links) or a plain "lat, lng" pair. */
export function parseMapLink(input: string): LatLngPoint | null {
  const text = input.trim()
  if (!text) return null
  let decoded = text
  try {
    decoded = decodeURIComponent(text)
  } catch {
    /* keep the raw text */
  }

  const tries: RegExp[] = [
    new RegExp(`!3d${NUM}!4d${NUM}`), // Google: exact place marker
    new RegExp(`@${NUM},${NUM}`), // Google: map centre
    new RegExp(`[?&#](?:q|ll|query|destination|daddr|center|sll)=${NUM}\\s*,\\s*${NUM}`), // Google / Apple
    new RegExp(`[?&]mlat=${NUM}&mlon=${NUM}`), // OpenStreetMap marker
    new RegExp(`#map=\\d+/${NUM}/${NUM}`), // OpenStreetMap view
    new RegExp(`^geo:${NUM},${NUM}`, 'i'), // geo: URI
    new RegExp(`/place/${NUM},${NUM}`),
  ]
  for (const re of tries) {
    const m = decoded.match(re)
    if (m) {
      const p = valid(parseFloat(m[1]), parseFloat(m[2]))
      if (p) return p
    }
  }
  // A bare "12.9716, 77.5946"
  if (/^[-\d.,\s]+$/.test(decoded)) {
    const m = decoded.match(PAIR)
    if (m) return valid(parseFloat(m[1]), parseFloat(m[2]))
  }
  return null
}

/** Shortened links hide their coordinates; a browser cannot open them to find out. */
export function isShortMapLink(input: string): boolean {
  return /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|bit\.ly|tinyurl\.com|t\.co|share\.google)/i.test(input)
}

/** Google short links (including the ones from the Share button) can be opened by the resolve-map-link function. */
export function isGoogleShortLink(input: string): boolean {
  return /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|share\.google)/i.test(input)
}
