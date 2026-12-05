import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { manageWorker } from './core.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const BAN = '876000h' // about 100 years: a deactivated login cannot sign in or refresh a session

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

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
  const result = await manageWorker(callerId, input, {
    async getProfile(id) {
      const { data } = await sb.from('profiles').select('role,active').eq('id', id).maybeSingle()
      return data ?? null
    },
    async getTeamWorker(workerId, supervisorId) {
      const { data: link } = await sb.from('workers').select('profile_id').eq('profile_id', workerId).eq('supervisor_id', supervisorId).maybeSingle()
      if (!link) return null
      const { data } = await sb.from('profiles').select('id,employee_id,active').eq('id', workerId).eq('role', 'worker').maybeSingle()
      return data ?? null
    },
    async openJobCount(workerId) {
      const { count } = await sb.from('assignments').select('id', { count: 'exact', head: true }).eq('worker_id', workerId).in('status', ['assigned', 'on_the_way', 'in_progress'])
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
  })
  return json(result.status, result.body)
})
