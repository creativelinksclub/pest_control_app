import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { useNotifications } from '../../lib/notifications'
import { fmtDateTime } from '../../lib/format'
import { EmptyState, PageHeader } from '../../components/ui'

export default function Notifications() {
  const { profile } = useAuth()
  const { items, unread, markRead, markAllRead } = useNotifications()
  const nav = useNavigate()
  const base = profile?.role === 'supervisor' ? '/supervisor' : '/worker'

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'You are all caught up'}
        action={
          unread > 0 && (
            <button className="btn btn-secondary" onClick={() => void markAllRead()}>
              Mark all as read
            </button>
          )
        }
      />
      {items.length === 0 ? (
        <EmptyState title="No notifications yet" hint="Updates about your jobs will appear here." />
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => {
                  void markRead(n.id)
                  if (n.assignment_id) nav(`${base}/jobs/${n.assignment_id}`)
                }}
                className={`card flex w-full items-start gap-3 p-4 text-left transition hover:shadow-pop ${n.read ? 'opacity-80' : 'border-l-4 border-l-brand'}`}
              >
                <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${n.read ? 'bg-black/5 text-muted' : 'bg-char text-lime'}`}>
                  <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-muted">{n.body}</p>}
                  <p className="mt-1 text-xs text-muted">{fmtDateTime(n.created_at)}</p>
                </div>
                {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-bad" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
