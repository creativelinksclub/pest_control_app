// Supabase Edge Function: create-worker
// Lets a signed-in supervisor add a worker login. The service-role key stays on the server (Supabase injects it);
// it is never sent to the browser.
//
// Deploy:  supabase functions deploy create-worker
// Secret:  supabase secrets set EMPLOYEE_EMAIL_DOMAIN=yourcompany.com   (must equal VITE_EMPLOYEE_EMAIL_DOMAIN)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createWorker } from './core.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const domain = Deno.env.get('EMPLOYEE_EMAIL_DOMAIN') ?? ''

  // Who is calling? Verify the JWT with Supabase; never trust a user id sent in the body.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  let callerId: string | null = null
  if (token) {
    const userClient = createClient(url, anonKey, { auth: { persistSession: false } })
    const { data } = await userClient.auth.getUser(token)
    callerId = data.user?.id ?? null
  }

  let input: Record<string, unknown> = {}
  try {
    input = await req.json()
  } catch {
    return json(400, { error: 'Invalid request.' })
  }

  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const result = await createWorker(callerId, input, {
    async getProfile(id) {
      const { data } = await sb.from('profiles').select('role,active').eq('id', id).maybeSingle()
      return data ?? null
    },
    async employeeIdExists(employeeId) {
      const { data } = await sb.from('profiles').select('id').ilike('employee_id', employeeId).maybeSingle()
      return Boolean(data)
    },
    async createAuthUser(email, password) {
      const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true })
      if (error || !data.user) return { error: error?.message ?? 'Could not create the login.' }
      return { id: data.user.id }
    },
    async deleteAuthUser(id) {
      await sb.auth.admin.deleteUser(id)
    },
    async insertProfile(row) {
      const { error } = await sb.from('profiles').insert(row)
      return error?.message ?? null
    },
    async insertWorker(row) {
      const { error } = await sb.from('workers').insert(row)
      return error?.message ?? null
    },
  }, domain)
  return json(result.status, result.body)
})
