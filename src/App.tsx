import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireRole } from './auth/AuthContext'
import { SupervisorLayout, WorkerLayout } from './components/Layouts'
import { configured } from './lib/supabase'
import RoleSelect from './pages/RoleSelect'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import Notifications from './pages/shared/Notifications'
import Profile from './pages/shared/Profile'
import SupervisorDashboard from './pages/supervisor/Dashboard'
import AssignTasks from './pages/supervisor/AssignTasks'
import Customers from './pages/supervisor/Customers'
import Workers from './pages/supervisor/Workers'
import WorkerDetail from './pages/supervisor/WorkerDetail'
import DeploymentCalendar from './pages/supervisor/DeploymentCalendar'
import CompletedJobs from './pages/supervisor/CompletedJobs'
import JobReview from './pages/supervisor/JobReview'
import WorkerHome from './pages/worker/Home'
import Upcoming from './pages/worker/Upcoming'
import WorkHistory from './pages/worker/WorkHistory'
import WorkerJobDetail from './pages/worker/JobDetail'

export default function App() {
  if (!configured) {
    return (
      <div className="mx-auto mt-24 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        <p className="text-base font-semibold">Supabase is not configured</p>
        <p className="mt-2">
          Copy <code>.env.example</code> to <code>.env</code>, set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
        </p>
      </div>
    )
  }

  return (
    <Routes>
      <Route path="/" element={<RoleSelect />} />
      <Route path="/login/:role" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      <Route
        path="/supervisor"
        element={
          <RequireRole role="supervisor">
            <SupervisorLayout />
          </RequireRole>
        }
      >
        <Route index element={<SupervisorDashboard />} />
        <Route path="assign" element={<AssignTasks />} />
        <Route path="customers" element={<Customers />} />
        <Route path="workers" element={<Workers />} />
        <Route path="workers/:id" element={<WorkerDetail />} />
        <Route path="calendar" element={<DeploymentCalendar />} />
        <Route path="completed" element={<CompletedJobs />} />
        <Route path="jobs/:id" element={<JobReview />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route
        path="/worker"
        element={
          <RequireRole role="worker">
            <WorkerLayout />
          </RequireRole>
        }
      >
        <Route index element={<WorkerHome />} />
        <Route path="upcoming" element={<Upcoming />} />
        <Route path="history" element={<WorkHistory />} />
        <Route path="jobs/:id" element={<WorkerJobDetail />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
