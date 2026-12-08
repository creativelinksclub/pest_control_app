// Supabase Edge Function: manage-supervisor
// Lets a MAIN supervisor add supervisor logins and reset / deactivate / reactivate the ones they added.
// The service-role key stays on the server (Supabase injects it); it is never sent to the browser.
//
// Deploy:  supabase functions deploy manage-supervisor
// Secret:  EMPLOYEE_EMAIL_DOMAIN (the same one create-worker already uses)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { manageSupervisor } from './core.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const BAN = '876000h' // about 100 years: a deactivated login cannot sign in or refresh a session
const OPEN = ['assigned', 'on_the_way', 'in_progress']

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const domain = Deno.env.get('EMPLOYEE_EMAIL_DOMAIN') ?? ''

  // Work out who is calling from the verified token, never from the request body.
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
  const result = await manageSupervisor(callerId, input, {
    async getSupervisor(id) {
      const { data: s } = await sb.from('supervisors').select('created_by').eq('profile_id', id).maybeSingle()
      if (!s) return null
      const { data: p } = await sb.from('profiles').select('id,employee_id,active').eq('id', id).eq('role', 'supervisor').maybeSingle()
      return p ? { ...p, created_by: s.created_by ?? null } : null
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
    async insertSupervisor(row) {
      const { error } = await sb.from('supervisors').insert(row)
      return error?.message ?? null
    },
    async activeWorkerCount(supervisorId) {
      const { data: links } = await sb.from('workers').select('profile_id').eq('supervisor_id', supervisorId)
      const ids = (links ?? []).map((l: { profile_id: string }) => l.profile_id)
      if (ids.length === 0) return 0
      const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true }).in('id', ids).eq('active', true)
      return count ?? 0
    },
    async openJobCount(supervisorId) {
      const { count } = await sb.from('assignments').select('id', { count: 'exact', head: true }).eq('supervisor_id', supervisorId).in('status', OPEN)
      return count ?? 0
    },
    async setPassword(id, password) {
      const { error } = await sb.auth.admin.updateUserById(id, { password })
      return error?.message ?? null
    },
    async setActive(id, active) {
      const banned = await sb.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : BAN })
      if (banned.error) return banned.error.message
      const { error } = await sb.from('profiles').update({ active }).eq('id', id)
      if (error) {
        await sb.auth.admin.updateUserById(id, { ban_duration: active ? BAN : 'none' }) // undo
        return error.message
      }
      return null
    },
  }, domain)
  return json(result.status, result.body)
})
