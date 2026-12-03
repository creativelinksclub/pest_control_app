import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from './supabase'
import type { AppNotification } from './types'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../components/ui'

interface NotifState {
  items: AppNotification[]
  unread: number
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
}
const Ctx = createContext<NotifState>({ items: [], unread: 0, markRead: async () => undefined, markAllRead: async () => undefined })
export const useNotifications = () => useContext(Ctx)

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState<AppNotification[]>([])

  const load = useCallback(async () => {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)
    setItems((data ?? []) as AppNotification[])
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        (payload) => {
          const n = payload.new as AppNotification
          setItems((prev) => (prev.some((p) => p.id === n.id) ? prev : [n, ...prev]))
          toast(n.title, 'info')
        },
      )
      .subscribe()
    // Safety net in case the realtime connection drops (e.g. phone sleeping).
    const timer = setInterval(() => void load(), 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      void supabase.removeChannel(channel)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, load])

  const markRead = async (id: string) => {
    setItems((p) => p.map((n) => (n.id === id ? { ...n, read: true } : n)))
    await supabase.from('notifications').update({ read: true }).eq('id', id)
  }
  const markAllRead = async () => {
    if (!profile) return
    setItems((p) => p.map((n) => ({ ...n, read: true })))
    await supabase.from('notifications').update({ read: true }).eq('user_id', profile.id).eq('read', false)
  }

  return <Ctx.Provider value={{ items, unread: items.filter((n) => !n.read).length, markRead, markAllRead }}>{children}</Ctx.Provider>
}

/**
 * Re-fetches a page's data when a new notification arrives (live update, no manual refresh).
 * Pass an assignment id to react only to notifications about that job.
 */
export function useRefreshOnNotification(reload: () => void, assignmentId?: string) {
  const { items } = useNotifications()
  const latest = items[0]
  const seen = useRef(latest?.id)
  useEffect(() => {
    if (!latest || latest.id === seen.current) return
    seen.current = latest.id
    if (!assignmentId || latest.assignment_id === assignmentId) reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?.id])
}
