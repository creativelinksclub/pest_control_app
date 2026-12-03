import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Bell,
  Bug,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { Avatar } from './ui'
import { NotificationsProvider, useNotifications } from '../lib/notifications'

function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${light ? 'bg-lime text-char' : 'bg-char text-lime'} shadow-sm`}>
        <Bug className="h-5 w-5" />
      </div>
      <span className={`text-base font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>PestCare Field</span>
    </div>
  )
}

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const SUPERVISOR_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Operations',
    items: [
      { to: '/supervisor', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/supervisor/assign', label: 'Assign Tasks', icon: ClipboardList },
      { to: '/supervisor/calendar', label: 'Deployment Calendar', icon: CalendarDays },
      { to: '/supervisor/completed', label: 'Completed Jobs', icon: CheckCircle2 },
    ],
  },
  {
    group: 'Management',
    items: [
      { to: '/supervisor/customers', label: 'Customers', icon: Building2 },
      { to: '/supervisor/workers', label: 'Workers', icon: Users },
    ],
  },
  { group: 'Account', items: [{ to: '/supervisor/profile', label: 'Profile', icon: UserCircle }] },
]

function BellLink({ to }: { to: string }) {
  const { unread } = useNotifications()
  return (
    <NavLink to={to} className="relative rounded-full bg-char p-3 text-white shadow-pop hover:bg-char-2" aria-label="Notifications">
      <Bell className="h-5 w-5" />
      {unread > 0 && (
        <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </NavLink>
  )
}

function SupervisorShell() {
  const { profile, signOut } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)

  const sidebar = (
    <div className="flex h-full flex-col bg-char px-3 py-5">
      <div className="px-3">
        <Logo light />
      </div>
      <nav className="mt-7 flex-1 space-y-5 overflow-y-auto">
        {SUPERVISOR_NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/40">{g.group}</p>
            <div className="space-y-0.5">
              {g.items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition ${
                      isActive ? 'bg-lime text-char' : 'text-white/65 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <n.icon className="h-[18px] w-[18px]" />
                  {n.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white/5 p-3">
        <Avatar name={profile?.full_name ?? ''} tone="light" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{profile?.full_name}</p>
          <p className="text-xs text-white/50">Supervisor · {profile?.employee_id}</p>
        </div>
        <button
          onClick={async () => {
            await signOut()
            nav('/')
          }}
          className="rounded-lg p-2 text-white/65 hover:bg-white/10 hover:text-white"
          aria-label="Log out"
          title="Log out"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 md:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-deep/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-xl">{sidebar}</aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 backdrop-blur-sm md:hidden">
        <button className="rounded-full bg-char p-2.5 text-white" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        <Logo />
        <BellLink to="/supervisor/notifications" />
      </header>
      <div className="md:pl-64">
        <div className="mx-auto hidden max-w-[1200px] justify-end px-8 pt-5 md:flex">
          <BellLink to="/supervisor/notifications" />
        </div>
        <main className="mx-auto max-w-[1200px] px-4 py-6 md:px-8 md:py-4">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function SupervisorLayout() {
  return (
    <NotificationsProvider>
      <SupervisorShell />
    </NotificationsProvider>
  )
}

const WORKER_NAV: NavItem[] = [
  { to: '/worker', label: 'Home', icon: Home, end: true },
  { to: '/worker/upcoming', label: 'Upcoming', icon: Clock },
  { to: '/worker/history', label: 'History', icon: History },
  { to: '/worker/notifications', label: 'Alerts', icon: Bell },
  { to: '/worker/profile', label: 'Profile', icon: UserCircle },
]

function WorkerShell() {
  const { unread } = useNotifications()
  const { profile } = useAuth()
  return (
    <div className="min-h-screen pb-32">
      <header className="sticky top-0 z-30 border-b border-char/10 bg-surface/80 px-4 py-2.5 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Logo />
          <NavLink to="/worker/profile" aria-label="Profile">
            <Avatar name={profile?.full_name ?? ''} size={34} />
          </NavLink>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5">
        <Outlet />
      </main>
      <nav className="fixed inset-x-3 bottom-3 z-30 mx-auto max-w-xl rounded-[28px] bg-char pb-[env(safe-area-inset-bottom)] shadow-pop">
        <div className="grid grid-cols-5 px-1">
          {WORKER_NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${isActive ? 'text-lime' : 'text-white/55'}`
              }
            >
              <n.icon className="h-6 w-6" />
              {n.label}
              {n.to === '/worker/notifications' && unread > 0 && (
                <span className="absolute right-[22%] top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

export function WorkerLayout() {
  return (
    <NotificationsProvider>
      <WorkerShell />
    </NotificationsProvider>
  )
}
