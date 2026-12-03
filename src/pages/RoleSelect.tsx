import { Link, Navigate } from 'react-router-dom'
import { Bug, ClipboardList, HardHat, ShieldCheck, Camera, MapPin } from 'lucide-react'
import { homePath, useAuth } from '../auth/AuthContext'
import { Spinner } from '../components/ui'

export function BrandPanel() {
  return (
    <div className="relative hidden flex-col justify-between overflow-hidden bg-char p-10 text-white lg:flex lg:w-[44%]">
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-lime/15 blur-3xl" />
      <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-char">
          <Bug className="h-5 w-5" />
        </div>
        <span className="text-lg font-semibold tracking-tight">PestCare Field</span>
      </div>
      <div className="relative">
        <h2 className="max-w-sm text-3xl font-semibold leading-tight tracking-tight text-white">Every job planned, proven and reviewed.</h2>
        <ul className="mt-8 space-y-4 text-sm text-white/75">
          <li className="flex items-center gap-3"><MapPin className="h-5 w-5 text-lime" /> Exact map locations for every visit</li>
          <li className="flex items-center gap-3"><Camera className="h-5 w-5 text-lime" /> Before and after photo proof, stored privately</li>
          <li className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-lime" /> Service reports, sign-off and a full audit trail</li>
        </ul>
      </div>
      <p className="relative text-xs text-white/40">Authorised staff only</p>
    </div>
  )
}

export default function RoleSelect() {
  const { profile, loading } = useAuth()
  if (loading) return <Spinner />
  if (profile) return <Navigate to={homePath(profile.role)} replace />

  return (
    <div className="flex min-h-screen">
      <BrandPanel />
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="mb-8 flex items-center gap-3 lg:hidden">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-char text-lime shadow-card">
            <Bug className="h-6 w-6" />
          </div>
          <span className="text-xl font-semibold tracking-tight">PestCare Field</span>
        </div>

        <div className="w-full max-w-md">
          <h1 className="text-center text-3xl font-semibold tracking-tight lg:text-left">Welcome! How would you like to continue?</h1>
          <p className="mt-2 text-center text-sm text-muted lg:text-left">Choose your role to sign in.</p>

          <div className="mt-8 space-y-3">
            <Link to="/login/supervisor" className="card group flex items-center gap-4 p-5 transition hover:border-accent/50 hover:shadow-pop">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
                <ClipboardList className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Supervisor</h2>
                <p className="text-sm text-muted">Assign tasks and manage workers.</p>
              </div>
            </Link>
            <Link to="/login/worker" className="card group flex items-center gap-4 p-5 transition hover:border-accent/50 hover:shadow-pop">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
                <HardHat className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Worker</h2>
                <p className="text-sm text-muted">View assignments and daily work.</p>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
