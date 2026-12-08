export type Role = 'admin' | 'supervisor' | 'worker'

export type JobStatus =
  | 'assigned'
  | 'on_the_way'
  | 'in_progress'
  | 'awaiting_review'
  | 'completed'
  | 'issue_reported'
  | 'cancelled'

export type Outcome = 'completed' | 'unable_to_complete' | 'customer_unavailable' | 'other_issue'
export type Category = 'BEFORE' | 'AFTER'

export interface Profile {
  id: string
  employee_id: string
  full_name: string
  phone: string | null
  role: Role
  active: boolean
}

export interface PersonLite {
  id: string
  full_name: string
  employee_id: string
  phone?: string | null
}

export interface Assignment {
  id: string
  supervisor_id: string
  worker_id: string
  task_type: string
  customer_id: string | null
  customer_name: string | null
  customer_phone: string | null
  address: string
  latitude: number | null
  longitude: number | null
  assignment_date: string // YYYY-MM-DD
  reporting_time: string // HH:MM:SS
  instructions: string | null
  priority: 'normal' | 'urgent'
  status: JobStatus
  started_at: string | null
  completed_at: string | null
  outcome: Outcome | null
  worker_remarks: string | null
  supervisor_remarks: string | null
  reviewed_at: string | null
  flagged_for_admin: boolean
  more_photos_requested: boolean
  cancelled_at: string | null
  cancel_reason: string | null
  series_id: string | null
  series_no: number | null
  series_total: number | null
  start_latitude: number | null
  start_longitude: number | null
  end_latitude: number | null
  end_longitude: number | null
  created_at: string
  updated_at: string
  worker?: PersonLite | null
  supervisor?: PersonLite | null
}

export interface JobPhoto {
  id: string
  assignment_id: string
  worker_id: string
  file_path: string
  category: Category
  remarks: string | null
  uploaded_at: string
  worker?: { full_name: string } | null
}

export interface JobUpdate {
  id: string
  assignment_id: string
  actor_id: string | null
  event_type: string
  message: string | null
  created_at: string
  actor?: { full_name: string } | null
}

export interface AppNotification {
  id: string
  user_id: string
  type: string
  title: string
  body: string | null
  assignment_id: string | null
  read: boolean
  created_at: string
}

export interface WorkerRow {
  profile_id: string
  supervisor_id: string
  profile: PersonLite & { active: boolean }
}

export interface Customer {
  id: string
  name: string
  phone: string | null
  address: string | null
  latitude: number | null
  longitude: number | null
  notes: string | null
  active: boolean
  created_at: string
}

export interface Chemical {
  name: string
  quantity: number
  unit: string
}

export interface ServiceReport {
  assignment_id: string
  worker_id: string
  chemicals: Chemical[]
  areas_treated: string
  findings: string | null
  recommendations: string | null
  signer_name: string | null
  signature_path: string | null
  updated_at: string
}

export interface AttendanceRow {
  id: string
  worker_id: string
  work_date: string
  check_in_at: string
  check_in_lat: number | null
  check_in_lng: number | null
  check_out_at: string | null
  check_out_lat: number | null
  check_out_lng: number | null
}

export type RepeatOption = 'none' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'
