// Pure logic for the resolve-map-link Edge Function (no Deno imports, so it can be unit-tested in Node).
// Opens a Google short link (maps.app.goo.gl, the Share button's share.google, goo.gl/maps) by following its redirects,
// then reads the coordinates from the address it ends up at, or from the page itself.
import { parseMapLink } from './maplink.ts'

export interface Page {
  status: number
  /** The Location header of a redirect. */
  location?: string | null
  /** The start of the page, for a final page that carries the coordinates in its text. */
  body?: string
}
export interface Io {
  get(url: string): Promise<Page>
}
export type Result = { status: 200; body: { lat: number; lng: number } } | { status: number; body: { error: string } }

const err = (status: number, error: string): Result => ({ status, body: { error } })
const MAX_HOPS = 6
const NOT_FOUND = 'Could not find a location in that link. Paste the full link from the address bar, or drag the pin on the map.'

/** Only Google addresses are ever fetched, so this cannot be used to reach other sites or internal services. */
export function isAllowedHost(host: string): boolean {
  const h = host.toLowerCase()
  return h === 'share.google' || h === 'maps.app.goo.gl' || h === 'goo.gl' || h === 'g.co' || /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(h)
}

function allowed(raw: string): URL | null {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && isAllowedHost(u.hostname) ? u : null
  } catch {
    return null
  }
}

const unescapeText = (t: string) =>
  t.replace(/\\u003d/gi, '=').replace(/\\u0026/gi, '&').replace(/\\u002f/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&')

/** Finds coordinates inside a Google page: a map image address, an embedded place link, or a coordinate pair. */
export function coordsFromPage(body: string) {
  const text = unescapeText(body)
  const tries: RegExp[] = [
    /center=(-?\d{1,3}\.\d+)(?:%2C|,)(-?\d{1,3}\.\d+)/i, // the page's map picture
    /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/, // exact place marker
    /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/, // map centre in a link
    /\[null,null,(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)\]/, // page data
  ]
  for (const re of tries) {
    const m = text.match(re)
    if (m) {
      const p = parseMapLink(`${m[1]}, ${m[2]}`)
      if (p) return p
    }
  }
  const link = text.match(/https:\/\/(?:www\.)?google\.[a-z.]+\/maps[^"'\\<>\s]+/i)
  return link ? parseMapLink(link[0]) : null
}

export async function resolveMapLink(input: unknown, io: Io): Promise<Result> {
  const raw = typeof input === 'string' ? input.trim() : ''
  let url = allowed(raw)
  if (!url) return err(400, 'Only Google Maps links can be opened this way. Paste the full link from the address bar instead.')

  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const fromUrl = parseMapLink(url.href)
    if (fromUrl) return { status: 200, body: fromUrl }

    let page: Page
    try {
      page = await io.get(url.href)
    } catch {
      return err(502, 'Could not open that link right now. Paste the full link from the address bar instead.')
    }
    if (page.status >= 300 && page.status < 400 && page.location) {
      let next: URL | null = null
      try {
        next = allowed(new URL(page.location, url).href)
      } catch {
        next = null
      }
      if (!next) return err(422, NOT_FOUND)
      url = next
      continue
    }
    if (page.status === 200 && page.body) {
      const p = coordsFromPage(page.body)
      return p ? { status: 200, body: p } : err(422, NOT_FOUND)
    }
    return err(422, NOT_FOUND)
  }
  return err(422, NOT_FOUND)
}
