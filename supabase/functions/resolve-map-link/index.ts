// Supabase Edge Function: resolve-map-link
// Opens a Google short link (maps.app.goo.gl, the Share button's share.google) for a signed-in supervisor and returns its
// coordinates. A browser cannot do this itself. Only Google addresses are fetched (see isAllowedHost in core.ts).
//
// Deploy:  supabase functions deploy resolve-map-link
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { resolveMapLink } from './core.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' })

  // Only a signed-in supervisor may use this.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  })
  const { data: role } = await sb.rpc('auth_role')
  if (role !== 'supervisor' && role !== 'admin') return json(403, { error: 'Only supervisors can use this.' })

  let input: { url?: unknown } = {}
  try {
    input = await req.json()
  } catch {
    return json(400, { error: 'Invalid request.' })
  }

  const result = await resolveMapLink(input.url, {
    async get(url) {
      const r = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'en' },
      })
      if (r.status >= 300 && r.status < 400) return { status: r.status, location: r.headers.get('location') }
      const body = r.status === 200 ? (await r.text()).slice(0, 1_500_000) : ''
      return { status: r.status, body }
    },
  })
  return json(result.status, result.body)
})
