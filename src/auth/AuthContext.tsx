import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { employeeEmail, supabase } from '../lib/supabase'
import type { Profile, Role } from '../lib/types'
import { Spinner } from '../components/ui'

interface AuthState {
  profile: Profile | null
  loading: boolean
  signIn: (employeeId: string, password: string, role: Role) => Promise<Profile>
  signOut: () => Promise<void>
}

const AuthCtx = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

async function fetchProfile(uid: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,employee_id,full_name,phone,role,active')
    .eq('id', uid)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data as Profile | null
}

const isAppRole = (r: Role) => r === 'supervisor' || r === 'worker'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!data.session) return
        const p = await fetchProfile(data.session.user.id)
        if (!alive) return
        if (p && p.active && isAppRole(p.role)) setProfile(p)
        else await supabase.auth.signOut()
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false)
      })

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setProfile(null)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn: AuthState['signIn'] = async (employeeId, password, role) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: employeeEmail(employeeId), password })
    if (error || !data.user) throw new Error('Incorrect Employee ID or password.')

    // The role chosen on the first screen grants nothing: the real role comes from the database.
    let p: Profile | null = null
    try {
      p = await fetchProfile(data.user.id)
    } catch {
      p = null
    }
    if (!p || !p.active) {
      await supabase.auth.signOut()
      throw new Error('This account is not active. Please contact your administrator.')
    }
    if (p.role !== role) {
      await supabase.auth.signOut()
      throw new Error(`This account is not a ${role} account. Go back and choose the correct role.`)
    }
    setProfile(p)
    return p
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setProfile(null)
  }

  return <AuthCtx.Provider value={{ profile, loading, signIn, signOut }}>{children}</AuthCtx.Provider>
}

export const homePath = (role: Role) => (role === 'supervisor' ? '/supervisor' : '/worker')

/** Client-side guard. Real enforcement is Row Level Security + RPC checks in the database. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (loading) return <Spinner />
  if (!profile) return <Navigate to="/" replace />
  if (profile.role !== role) return <Navigate to={homePath(profile.role)} replace />
  return <>{children}</>
}
