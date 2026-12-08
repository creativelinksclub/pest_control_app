-- =====================================================================
-- Pest Control Workforce – database schema, RPCs, RLS and storage
-- Run once in the Supabase SQL editor (or as a migration).
-- If you already have tables with these names, review before running;
-- all objects use "if not exists" / "create or replace" where possible.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Types ----------------------------------------------------
do $$ begin create type user_role as enum ('admin','supervisor','worker'); exception when duplicate_object then null; end $$;
do $$ begin create type job_status as enum ('assigned','on_the_way','in_progress','awaiting_review','completed','issue_reported','cancelled'); exception when duplicate_object then null; end $$;
do $$ begin create type photo_category as enum ('BEFORE','AFTER'); exception when duplicate_object then null; end $$;
do $$ begin create type completion_outcome as enum ('completed','unable_to_complete','customer_unavailable','other_issue'); exception when duplicate_object then null; end $$;

-- ---------- Tables ---------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  employee_id text not null,
  full_name text not null,
  phone text,
  role user_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_employee_id_key on profiles (lower(employee_id));

create table if not exists supervisors (
  profile_id uuid primary key references profiles(id) on delete cascade
);
-- Who added this supervisor. NULL = a main supervisor (created with the admin script / SQL), who may add more supervisors.
alter table supervisors add column if not exists created_by uuid references profiles(id);
create index if not exists supervisors_created_by_idx on supervisors (created_by);

create table if not exists workers (
  profile_id uuid primary key references profiles(id) on delete cascade,
  supervisor_id uuid not null references supervisors(profile_id)
);
create index if not exists workers_supervisor_idx on workers (supervisor_id);

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  supervisor_id uuid not null,
  worker_id uuid not null,
  task_type text not null,
  customer_name text,
  address text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  assignment_date date not null,
  reporting_time time not null,
  instructions text,
  priority text not null default 'normal' check (priority in ('normal','urgent')),
  status job_status not null default 'assigned',
  started_at timestamptz,
  start_latitude double precision,
  start_longitude double precision,
  completed_at timestamptz,
  outcome completion_outcome,
  worker_remarks text,
  supervisor_remarks text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  flagged_for_admin boolean not null default false,
  more_photos_requested boolean not null default false,
  cancelled_at timestamptz,
  cancel_reason text,
  reminder_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assignments_supervisor_fkey foreign key (supervisor_id) references profiles(id),
  constraint assignments_worker_fkey foreign key (worker_id) references profiles(id)
);
create index if not exists assignments_worker_date_idx on assignments (worker_id, assignment_date);
create index if not exists assignments_supervisor_date_idx on assignments (supervisor_id, assignment_date);

-- Audit trail of everything that happens to a job. Written only by the RPCs below.
create table if not exists job_updates (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id),
  actor_id uuid,
  event_type text not null,
  message text,
  data jsonb,
  created_at timestamptz not null default now(),
  constraint job_updates_actor_fkey foreign key (actor_id) references profiles(id)
);
create index if not exists job_updates_assignment_idx on job_updates (assignment_id, created_at);

-- Photo evidence. Rows are never updated or deleted through the app.
create table if not exists job_photos (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id),
  worker_id uuid not null,
  file_path text not null,
  category photo_category not null,
  remarks text,
  uploaded_at timestamptz not null default now(),
  constraint job_photos_worker_fkey foreign key (worker_id) references profiles(id),
  constraint job_photos_path_chk check (file_path like assignment_id::text || '/%')
);
create index if not exists job_photos_assignment_idx on job_photos (assignment_id, category);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  assignment_id uuid references assignments(id),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

-- Password reset requests raised from the login screen; the administrator resets passwords.
create table if not exists password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);


-- ---------- v2 additions: customers, recurring jobs, service reports, attendance ----------
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  supervisor_id uuid not null references profiles(id),
  name text not null,
  phone text,
  address text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists customers_supervisor_idx on customers (supervisor_id, lower(name));

-- Each supervisor keeps their own list of task (pest) types. "Other" is built in and is not stored here.
create table if not exists task_types (
  id uuid primary key default gen_random_uuid(),
  supervisor_id uuid not null references profiles(id),
  name text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists task_types_unique on task_types (supervisor_id, lower(name));

alter table assignments add column if not exists customer_id uuid references customers(id);
alter table assignments add column if not exists customer_phone text;
alter table assignments add column if not exists series_id uuid;
alter table assignments add column if not exists series_no int;
alter table assignments add column if not exists series_total int;
-- The map location is optional: a job can be assigned with just an address.
alter table assignments alter column latitude drop not null;
alter table assignments alter column longitude drop not null;
alter table assignments add column if not exists end_latitude double precision;
alter table assignments add column if not exists end_longitude double precision;
alter table assignments add column if not exists overdue_notified boolean not null default false;
create index if not exists assignments_series_idx on assignments (series_id);
create index if not exists assignments_customer_idx on assignments (customer_id);

-- One treatment report per job: chemicals used, areas, findings and the customer's sign-off.
create table if not exists service_reports (
  assignment_id uuid primary key references assignments(id),
  worker_id uuid not null references profiles(id),
  chemicals jsonb not null default '[]'::jsonb check (jsonb_typeof(chemicals) = 'array'),
  areas_treated text not null,
  findings text,
  recommendations text,
  signer_name text,
  signature_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_reports_sig_chk check (signature_path is null or signature_path like assignment_id::text || '/%')
);

-- Daily attendance: one row per worker per day.
create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references profiles(id),
  work_date date not null,
  check_in_at timestamptz not null default now(),
  check_in_lat double precision,
  check_in_lng double precision,
  check_out_at timestamptz,
  check_out_lat double precision,
  check_out_lng double precision,
  unique (worker_id, work_date)
);

-- ---------- Helper functions (used by policies and RPCs) -------------
create or replace function public.auth_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.can_access_assignment(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.auth_role() is not null and exists (
    select 1 from public.assignments a
    where a.id = p_id
      and (a.worker_id = auth.uid() or a.supervisor_id = auth.uid() or public.auth_role() = 'admin')
  )
$$;

create or replace function public.log_update(p_assignment uuid, p_type text, p_message text default null, p_data jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into public.job_updates (assignment_id, actor_id, event_type, message, data)
  values (p_assignment, auth.uid(), p_type, p_message, p_data)
$$;

create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_assignment uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, type, title, body, assignment_id)
  values (p_user, p_type, p_title, p_body, p_assignment)
$$;

-- ---------- Row Level Security ---------------------------------------
-- Policies call (select auth.uid()) so Postgres evaluates it once per query, not once per row.
-- Indexes on foreign keys that are not indexed yet (keeps joins and deletes fast as the history grows).
create index if not exists job_photos_worker_idx on job_photos (worker_id);
create index if not exists job_updates_actor_idx on job_updates (actor_id);
create index if not exists notifications_assignment_idx on notifications (assignment_id);
create index if not exists service_reports_worker_idx on service_reports (worker_id);

alter table profiles enable row level security;
alter table supervisors enable row level security;
alter table workers enable row level security;
alter table assignments enable row level security;
alter table job_updates enable row level security;
alter table job_photos enable row level security;
alter table notifications enable row level security;
alter table password_reset_requests enable row level security;  -- no policies: RPC / service role only
alter table customers enable row level security;
alter table task_types enable row level security;
alter table service_reports enable row level security;
alter table attendance enable row level security;

drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated using (
  id = (select auth.uid())
  or (select public.auth_role()) = 'admin'
  or exists (select 1 from workers w where w.profile_id = profiles.id and w.supervisor_id = (select auth.uid()))
  or exists (select 1 from workers w where w.profile_id = (select auth.uid()) and w.supervisor_id = profiles.id)
  or exists (select 1 from assignments a where a.supervisor_id = profiles.id and a.worker_id = (select auth.uid()))
);

drop policy if exists supervisors_select on supervisors;
create policy supervisors_select on supervisors for select to authenticated using (
  profile_id = (select auth.uid()) or (select public.auth_role()) = 'admin'
);

drop policy if exists workers_select on workers;
create policy workers_select on workers for select to authenticated using (
  profile_id = (select auth.uid()) or supervisor_id = (select auth.uid()) or (select public.auth_role()) = 'admin'
);

drop policy if exists assignments_select on assignments;
create policy assignments_select on assignments for select to authenticated using (
  (select public.auth_role()) is not null
  and (worker_id = (select auth.uid()) or supervisor_id = (select auth.uid()) or (select public.auth_role()) = 'admin')
);

drop policy if exists job_updates_select on job_updates;
create policy job_updates_select on job_updates for select to authenticated using (
  public.can_access_assignment(assignment_id)
);

drop policy if exists job_photos_select on job_photos;
create policy job_photos_select on job_photos for select to authenticated using (
  public.can_access_assignment(assignment_id)
);

-- Workers add AFTER photos while the job is in progress. Before-work photos are no longer taken.
drop policy if exists job_photos_insert on job_photos;
create policy job_photos_insert on job_photos for insert to authenticated with check (
  worker_id = (select auth.uid())
  and (select public.auth_role()) = 'worker'
  and exists (
    select 1 from assignments a
    where a.id = assignment_id and a.worker_id = (select auth.uid())
      and category = 'AFTER' and a.status = 'in_progress'
  )
);

drop policy if exists notifications_select on notifications;
create policy notifications_select on notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists notifications_update on notifications;
create policy notifications_update on notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));


drop policy if exists customers_select on customers;
create policy customers_select on customers for select to authenticated using (
  supervisor_id = (select auth.uid()) or (select public.auth_role()) = 'admin'
);

drop policy if exists service_reports_select on service_reports;
create policy service_reports_select on service_reports for select to authenticated using (
  public.can_access_assignment(assignment_id)
);

drop policy if exists attendance_select on attendance;
create policy attendance_select on attendance for select to authenticated using (
  (select public.auth_role()) is not null and (
    worker_id = (select auth.uid())
    or (select public.auth_role()) = 'admin'
    or exists (select 1 from workers w where w.profile_id = attendance.worker_id and w.supervisor_id = (select auth.uid()))
  )
);

-- ---------- Table privileges -----------------------------------------
-- Clients can only read, add photos, and mark their own notifications as read.
-- Every other change goes through the RPCs below (which also write the audit trail).
revoke all on all tables in schema public from anon, authenticated;
-- The server side (Edge Functions and scripts/admin.mjs) uses the service_role and needs normal table access.
grant select, insert, update, delete on all tables in schema public to service_role;
grant select on profiles, supervisors, workers, assignments, job_updates, job_photos, notifications,
  customers, service_reports, attendance to authenticated;
grant insert (assignment_id, worker_id, file_path, category, remarks) on job_photos to authenticated;
grant update (read) on notifications to authenticated;

-- ---------- Supervisor RPCs ------------------------------------------
drop function if exists public.create_assignment(uuid, text, text, text, double precision, double precision, date, time, text, text);
drop function if exists public.edit_assignment(uuid, text, text, text, double precision, double precision, date, time, text, text);
drop function if exists public.cancel_assignment(uuid, text);

create or replace function public.save_customer(
  p_id uuid, p_name text, p_phone text, p_address text,
  p_lat double precision, p_lng double precision, p_notes text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can manage customers'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Customer name is required'; end if;
  if p_id is null then
    insert into customers (supervisor_id, name, phone, address, latitude, longitude, notes)
    values (auth.uid(), trim(p_name), nullif(trim(coalesce(p_phone,'')), ''), nullif(trim(coalesce(p_address,'')), ''),
            p_lat, p_lng, nullif(trim(coalesce(p_notes,'')), ''))
    returning id into v_id;
  else
    update customers set name = trim(p_name), phone = nullif(trim(coalesce(p_phone,'')), ''),
      address = nullif(trim(coalesce(p_address,'')), ''), latitude = p_lat, longitude = p_lng,
      notes = nullif(trim(coalesce(p_notes,'')), '')
    where id = p_id and supervisor_id = auth.uid()
    returning id into v_id;
    if v_id is null then raise exception 'Customer not found'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_customer_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can manage customers'; end if;
  update customers set active = p_active where id = p_id and supervisor_id = auth.uid();
  if not found then raise exception 'Customer not found'; end if;
end $$;

-- p_repeat: none | weekly | monthly | quarterly | yearly. p_repeat_count = total visits (2-12) when repeating.
-- Every visit becomes its own assignment (own photos, report and review) sharing a series id.
-- ---------- task types (supervisor can add / remove) ----------
create or replace function public.get_task_types() returns text[]
language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can manage task types'; end if;
  if not exists (select 1 from task_types where supervisor_id = auth.uid()) then
    insert into task_types (supervisor_id, name)
    select auth.uid(), n from unnest(array['General Pest Control','Cockroach Treatment','Termite Treatment','Rodent Control','Mosquito Treatment','Bed Bug Treatment','Ant Treatment']) with ordinality as t(n, i) order by i;
  end if;
  return coalesce((select array_agg(name order by created_at, name) from task_types where supervisor_id = auth.uid()), array[]::text[]);
end $$;

create or replace function public.add_task_type(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare v text := regexp_replace(trim(coalesce(p_name,'')), '\s+', ' ', 'g');
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can manage task types'; end if;
  perform public.get_task_types();
  if length(v) < 2 or length(v) > 40 then raise exception 'Task type must be 2 to 40 characters'; end if;
  if lower(v) = 'other' or lower(v) like 'other:%' then raise exception '"Other" is built in. Choose it in the list and describe the task.'; end if;
  if (select count(*) from task_types where supervisor_id = auth.uid()) >= 40 then raise exception 'You can keep up to 40 task types'; end if;
  if exists (select 1 from task_types where supervisor_id = auth.uid() and lower(name) = lower(v)) then raise exception '% is already in the list', v; end if;
  insert into task_types (supervisor_id, name) values (auth.uid(), v);
end $$;

create or replace function public.remove_task_type(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can manage task types'; end if;
  delete from task_types where supervisor_id = auth.uid() and lower(name) = lower(trim(coalesce(p_name,'')));
  if not found then raise exception 'Task type not found'; end if;
end $$;

create or replace function public.create_assignment(
  p_worker uuid, p_task_type text, p_customer_id uuid, p_customer text, p_customer_phone text, p_address text,
  p_lat double precision, p_lng double precision,
  p_date date, p_time time, p_instructions text, p_priority text,
  p_repeat text default 'none', p_repeat_count int default 1
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_first uuid; v_series uuid; v_n int := 1; v_step interval; v_i int;
        v_name text := nullif(trim(coalesce(p_customer,'')), ''); v_phone text := nullif(trim(coalesce(p_customer_phone,'')), '');
begin
  if public.auth_role() is distinct from 'supervisor' then
    raise exception 'Only supervisors can assign tasks';
  end if;
  if not exists (
    select 1 from workers w join profiles p on p.id = w.profile_id
    where w.profile_id = p_worker and w.supervisor_id = auth.uid() and p.active
  ) then
    raise exception 'You are not authorized to assign work to this worker';
  end if;
  if coalesce(trim(p_task_type), '') = '' or coalesce(trim(p_address), '') = '' then
    raise exception 'Task type and work address are required';
  end if;
  if lower(trim(p_task_type)) = 'other' or (lower(trim(p_task_type)) like 'other:%' and length(trim(substr(trim(p_task_type), 7))) < 2) then
    raise exception 'Describe the task when you choose Other';
  end if;
  if (p_lat is null) <> (p_lng is null) then
    raise exception 'The map location is incomplete';
  end if;
  if p_date is null or p_time is null then
    raise exception 'Assignment date and reporting time are required';
  end if;
  if coalesce(p_priority, 'normal') not in ('normal','urgent') then raise exception 'Invalid priority'; end if;
  if p_customer_id is not null then
    select name, coalesce(v_phone, phone) into v_name, v_phone from customers where id = p_customer_id and supervisor_id = auth.uid();
    if not found then raise exception 'Customer not found'; end if;
  end if;
  if v_name is null then raise exception 'Customer name is required'; end if;
  if v_phone is null then raise exception 'Customer phone number is required'; end if;

  p_repeat := coalesce(nullif(p_repeat, ''), 'none');
  if p_repeat not in ('none','weekly','monthly','quarterly','yearly') then raise exception 'Invalid repeat option'; end if;
  if p_repeat <> 'none' then
    if p_repeat_count is null or p_repeat_count < 2 or p_repeat_count > 12 then
      raise exception 'A repeating job needs between 2 and 12 visits';
    end if;
    v_n := p_repeat_count;
    v_series := gen_random_uuid();
    v_step := case p_repeat when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
                            when 'quarterly' then interval '3 months' else interval '1 year' end;
  end if;

  for v_i in 0 .. v_n - 1 loop
    insert into assignments (supervisor_id, worker_id, task_type, customer_id, customer_name, customer_phone, address,
                             latitude, longitude, assignment_date, reporting_time, instructions, priority,
                             series_id, series_no, series_total)
    values (auth.uid(), p_worker, trim(p_task_type), p_customer_id, v_name, v_phone, trim(p_address),
            p_lat, p_lng, case when v_series is null then p_date else (p_date + v_step * v_i)::date end, p_time,
            nullif(trim(coalesce(p_instructions,'')), ''), coalesce(nullif(p_priority,''), 'normal'),
            v_series, case when v_series is null then null else v_i + 1 end, case when v_series is null then null else v_n end)
    returning id into v_id;
    if v_i = 0 then v_first := v_id; end if;
    perform public.log_update(v_id, 'created', case when v_series is null then 'Assignment created'
      else 'Assignment created (visit ' || (v_i + 1) || ' of ' || v_n || ')' end);
  end loop;

  perform public.notify(p_worker, 'assigned',
    case when p_priority = 'urgent' then 'URGENT: new job assigned' else 'New job assigned' end,
    trim(p_task_type) || ' at ' || trim(p_address) || ' on ' || to_char(p_date, 'DD Mon YYYY') ||
      ' at ' || to_char(p_time, 'HH12:MI AM') || case when v_n > 1 then ' (+' || (v_n - 1) || ' repeat visits)' else '' end,
    v_first);
  return v_first;
end $$;

create or replace function public.edit_assignment(
  p_id uuid, p_task_type text, p_customer_id uuid, p_customer text, p_customer_phone text, p_address text,
  p_lat double precision, p_lng double precision,
  p_date date, p_time time, p_instructions text, p_priority text
) returns void language plpgsql security definer set search_path = public as $$
declare a assignments; v_loc boolean; v_when boolean;
        v_name text := nullif(trim(coalesce(p_customer,'')), ''); v_phone text := nullif(trim(coalesce(p_customer_phone,'')), '');
begin
  if public.auth_role() is distinct from 'supervisor' then
    raise exception 'Only supervisors can edit assignments';
  end if;
  select * into a from assignments where id = p_id and supervisor_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status not in ('assigned','on_the_way') then
    raise exception 'This assignment can no longer be edited because work has started or finished';
  end if;
  if coalesce(trim(p_task_type), '') = '' or coalesce(trim(p_address), '') = '' then
    raise exception 'Task type and work address are required';
  end if;
  if lower(trim(p_task_type)) = 'other' or (lower(trim(p_task_type)) like 'other:%' and length(trim(substr(trim(p_task_type), 7))) < 2) then
    raise exception 'Describe the task when you choose Other';
  end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'The map location is incomplete'; end if;
  if p_date is null or p_time is null then raise exception 'Assignment date and reporting time are required'; end if;
  if coalesce(p_priority, 'normal') not in ('normal','urgent') then raise exception 'Invalid priority'; end if;
  if p_customer_id is not null and not exists (select 1 from customers where id = p_customer_id and supervisor_id = auth.uid()) then
    raise exception 'Customer not found';
  end if;
  if v_name is null then raise exception 'Customer name is required'; end if;
  if v_phone is null then raise exception 'Customer phone number is required'; end if;

  v_loc := a.address is distinct from trim(p_address) or a.latitude is distinct from p_lat or a.longitude is distinct from p_lng;
  v_when := a.assignment_date is distinct from p_date or a.reporting_time is distinct from p_time;

  update assignments set
    task_type = trim(p_task_type), customer_id = p_customer_id,
    customer_name = v_name, customer_phone = v_phone,
    address = trim(p_address), latitude = p_lat, longitude = p_lng,
    assignment_date = p_date, reporting_time = p_time,
    instructions = nullif(trim(coalesce(p_instructions,'')), ''),
    priority = coalesce(nullif(p_priority,''), 'normal'),
    reminder_sent = case when v_when then false else reminder_sent end,
    overdue_notified = case when v_when then false else overdue_notified end,
    updated_at = now()
  where id = p_id;

  perform public.log_update(p_id, 'edited', 'Assignment edited', jsonb_build_object(
    'task_type', a.task_type, 'customer_name', a.customer_name, 'address', a.address,
    'latitude', a.latitude, 'longitude', a.longitude, 'assignment_date', a.assignment_date,
    'reporting_time', a.reporting_time, 'instructions', a.instructions, 'priority', a.priority));

  if v_loc then
    perform public.notify(a.worker_id, 'location_changed', 'Job location changed',
      'New location: ' || trim(p_address), p_id);
  end if;
  if v_when then
    perform public.notify(a.worker_id, 'time_changed', 'Reporting time changed',
      'Now ' || to_char(p_date, 'DD Mon YYYY') || ' at ' || to_char(p_time, 'HH12:MI AM'), p_id);
  end if;
  if not v_loc and not v_when then
    perform public.notify(a.worker_id, 'updated', 'Job details updated', trim(p_task_type) || ' – details were updated', p_id);
  end if;
end $$;

-- p_series = true also cancels every later visit of the same repeating job that has not been started.
create or replace function public.cancel_assignment(p_id uuid, p_reason text, p_series boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare a assignments; r assignments; v_reason text := nullif(trim(coalesce(p_reason,'')), '');
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can cancel assignments'; end if;
  select * into a from assignments where id = p_id and supervisor_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status in ('completed','cancelled','awaiting_review') then
    raise exception 'This assignment can no longer be cancelled';
  end if;
  for r in
    select * from assignments x
    where x.id = p_id
       or (p_series and a.series_id is not null and x.series_id = a.series_id and x.supervisor_id = auth.uid()
           and x.status in ('assigned','on_the_way') and (x.assignment_date, x.reporting_time) > (a.assignment_date, a.reporting_time))
    for update
  loop
    update assignments set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason, updated_at = now() where id = r.id;
    perform public.log_update(r.id, 'cancelled', coalesce(v_reason, 'Assignment cancelled'));
    perform public.notify(r.worker_id, 'cancelled', 'Job cancelled',
      r.task_type || ' at ' || r.address || ' on ' || to_char(r.assignment_date, 'DD Mon YYYY') || ' was cancelled', r.id);
  end loop;
end $$;

-- p_action: approve | request_photos | flag | remark | reopen
create or replace function public.supervisor_review_job(p_id uuid, p_action text, p_remarks text)
returns void language plpgsql security definer set search_path = public as $$
declare a assignments; v_rem text := nullif(trim(coalesce(p_remarks,'')), '');
begin
  if public.auth_role() is distinct from 'supervisor' then raise exception 'Only supervisors can review jobs'; end if;
  select * into a from assignments where id = p_id and supervisor_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status = 'cancelled' then raise exception 'This assignment was cancelled'; end if;

  if p_action = 'approve' then
    if a.status <> 'awaiting_review' then raise exception 'Only jobs awaiting review can be approved'; end if;
    update assignments set status = 'completed', reviewed_at = now(), reviewed_by = auth.uid(),
      supervisor_remarks = coalesce(v_rem, supervisor_remarks), updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'approved', coalesce(v_rem, 'Completion approved'));
    perform public.notify(a.worker_id, 'approved', 'Job approved', a.task_type || ' at ' || a.address || ' was approved', p_id);

  elsif p_action = 'request_photos' then
    if a.status <> 'awaiting_review' then raise exception 'Additional photos can only be requested while a job is awaiting review'; end if;
    if v_rem is null then raise exception 'Add a remark explaining which photos are needed'; end if;
    update assignments set status = 'in_progress', more_photos_requested = true, completed_at = null,
      supervisor_remarks = v_rem, updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'more_photos_requested', v_rem);
    perform public.notify(a.worker_id, 'more_photos', 'More photos requested', v_rem, p_id);

  elsif p_action = 'flag' then
    if v_rem is null then raise exception 'Add a remark describing the issue for the administrator'; end if;
    update assignments set flagged_for_admin = true, supervisor_remarks = v_rem,
      status = case when a.status in ('awaiting_review','in_progress') then 'issue_reported' else a.status end,
      updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'flagged', v_rem);

  elsif p_action = 'remark' then
    if v_rem is null then raise exception 'Write a remark first'; end if;
    update assignments set supervisor_remarks = v_rem, updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'remark', v_rem);

  elsif p_action = 'reopen' then
    if a.status <> 'issue_reported' then raise exception 'Only jobs with a reported issue can be re-opened'; end if;
    update assignments set status = case when a.started_at is not null then 'in_progress'::job_status else 'assigned'::job_status end,
      outcome = null, supervisor_remarks = coalesce(v_rem, supervisor_remarks), updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'reopened', coalesce(v_rem, 'Job re-opened'));
    perform public.notify(a.worker_id, 'reopened', 'Job re-opened', coalesce(v_rem, a.task_type || ' at ' || a.address), p_id);
  else
    raise exception 'Unknown action';
  end if;
end $$;

-- ---------- Worker RPCs ----------------------------------------------
create or replace function public.worker_on_the_way(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a assignments;
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  select * into a from assignments where id = p_id and worker_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status <> 'assigned' then raise exception 'Status can only be set to On the Way for newly assigned jobs'; end if;
  update assignments set status = 'on_the_way', updated_at = now() where id = p_id;
  perform public.log_update(p_id, 'on_the_way', 'Worker is on the way');
end $$;

create or replace function public.worker_photos_submitted(p_id uuid, p_category photo_category, p_count int)
returns void language plpgsql security definer set search_path = public as $$
declare a assignments; v_name text;
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  if p_category <> 'AFTER' then raise exception 'Only after-work photos are used'; end if;
  select * into a from assignments where id = p_id and worker_id = auth.uid();
  if not found then raise exception 'Assignment not found'; end if;
  select full_name into v_name from profiles where id = auth.uid();
  perform public.log_update(p_id, 'photos_' || lower(p_category::text), p_count || ' photo(s) submitted');
  perform public.notify(a.supervisor_id, 'photos_' || lower(p_category::text),
    'After-work photos submitted',
    v_name || ' submitted ' || p_count || ' photo(s) for ' || a.task_type || ' at ' || a.address, p_id);
end $$;

create or replace function public.worker_start_job(p_id uuid, p_lat double precision default null, p_lng double precision default null)
returns void language plpgsql security definer set search_path = public as $$
declare a assignments; v_name text;
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  select * into a from assignments where id = p_id and worker_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status not in ('assigned','on_the_way') then raise exception 'This job cannot be started (status: %)', a.status; end if;
  update assignments set status = 'in_progress', started_at = now(), start_latitude = p_lat, start_longitude = p_lng, updated_at = now()
  where id = p_id;
  select full_name into v_name from profiles where id = auth.uid();
  perform public.log_update(p_id, 'started', 'Job started');
  perform public.notify(a.supervisor_id, 'job_started', 'Job started',
    v_name || ' started ' || a.task_type || ' at ' || a.address, p_id);
end $$;

drop function if exists public.worker_complete_job(uuid, completion_outcome, text);
create or replace function public.worker_complete_job(
  p_id uuid, p_outcome completion_outcome, p_remarks text,
  p_lat double precision default null, p_lng double precision default null
) returns void language plpgsql security definer set search_path = public as $$
declare a assignments; v_name text; v_rem text := nullif(trim(coalesce(p_remarks,'')), '');
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  select * into a from assignments where id = p_id and worker_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  select full_name into v_name from profiles where id = auth.uid();

  if p_outcome = 'completed' then
    if a.status <> 'in_progress' then raise exception 'Start the job before completing it'; end if;
    if not exists (select 1 from job_photos where assignment_id = p_id and category = 'AFTER') then
      raise exception 'Submit at least one after-work photo before completing the job';
    end if;
    if not exists (select 1 from service_reports where assignment_id = p_id) then
      raise exception 'Fill in the service report (areas treated and chemicals used) before completing the job';
    end if;
    update assignments set status = 'awaiting_review', outcome = 'completed', completed_at = now(),
      end_latitude = p_lat, end_longitude = p_lng,
      worker_remarks = v_rem, more_photos_requested = false, updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'completion_submitted', coalesce(v_rem, 'Completion submitted'));
    perform public.notify(a.supervisor_id, 'job_completed', 'Job completed – review needed',
      v_name || ' completed ' || a.task_type || ' at ' || a.address, p_id);
  else
    if a.status not in ('assigned','on_the_way','in_progress') then raise exception 'An issue cannot be reported for this job'; end if;
    if v_rem is null then raise exception 'Please explain the problem so your supervisor can help'; end if;
    update assignments set status = 'issue_reported', outcome = p_outcome, worker_remarks = v_rem, updated_at = now() where id = p_id;
    perform public.log_update(p_id, 'issue_reported', p_outcome::text || ': ' || v_rem);
    perform public.notify(a.supervisor_id, 'issue_reported', 'Issue reported',
      v_name || ' reported an issue at ' || a.address || ': ' || v_rem, p_id);
  end if;
end $$;

-- p_chemicals: [{"name": "...", "quantity": 250, "unit": "ml"}, ...]  (may be empty for inspections)
create or replace function public.worker_save_service_report(
  p_id uuid, p_chemicals jsonb, p_areas text, p_findings text, p_recommendations text,
  p_signer text, p_signature_path text
) returns void language plpgsql security definer set search_path = public as $$
declare a assignments; c jsonb; v_chem jsonb := coalesce(p_chemicals, '[]'::jsonb);
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  select * into a from assignments where id = p_id and worker_id = auth.uid() for update;
  if not found then raise exception 'Assignment not found'; end if;
  if a.status <> 'in_progress' then raise exception 'The service report can only be filled in while the job is in progress'; end if;
  if coalesce(trim(p_areas), '') = '' then raise exception 'Enter the areas treated'; end if;
  if jsonb_typeof(v_chem) <> 'array' then raise exception 'Chemicals must be a list'; end if;
  for c in select * from jsonb_array_elements(v_chem) loop
    if coalesce(trim(c->>'name'), '') = '' then raise exception 'Every chemical needs a name'; end if;
    if coalesce(c->>'quantity', '') !~ '^[0-9]+(\.[0-9]+)?$' or (c->>'quantity')::numeric <= 0 then
      raise exception 'Every chemical needs a quantity greater than zero';
    end if;
  end loop;
  p_signature_path := nullif(trim(coalesce(p_signature_path, '')), '');
  if p_signature_path is not null and p_signature_path not like p_id::text || '/%' then
    raise exception 'Invalid signature file';
  end if;

  insert into service_reports (assignment_id, worker_id, chemicals, areas_treated, findings, recommendations, signer_name, signature_path)
  values (p_id, auth.uid(), v_chem, trim(p_areas), nullif(trim(coalesce(p_findings,'')), ''),
          nullif(trim(coalesce(p_recommendations,'')), ''), nullif(trim(coalesce(p_signer,'')), ''), p_signature_path)
  on conflict (assignment_id) do update set chemicals = excluded.chemicals, areas_treated = excluded.areas_treated,
    findings = excluded.findings, recommendations = excluded.recommendations, signer_name = excluded.signer_name,
    signature_path = coalesce(excluded.signature_path, service_reports.signature_path), updated_at = now();
  perform public.log_update(p_id, 'service_report', 'Service report saved' ||
    case when p_signature_path is not null then ' with customer signature' else '' end);
end $$;

-- ---------- Attendance ------------------------------------------------
create or replace function public.worker_check_in(p_date date, p_lat double precision default null, p_lng double precision default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  if p_date is null or abs(p_date - current_date) > 1 then raise exception 'Invalid date'; end if;
  if exists (select 1 from attendance where worker_id = auth.uid() and work_date = p_date) then
    raise exception 'You have already checked in today';
  end if;
  insert into attendance (worker_id, work_date, check_in_lat, check_in_lng) values (auth.uid(), p_date, p_lat, p_lng);
end $$;

create or replace function public.worker_check_out(p_date date, p_lat double precision default null, p_lng double precision default null)
returns void language plpgsql security definer set search_path = public as $$
declare r attendance;
begin
  if public.auth_role() is distinct from 'worker' then raise exception 'Only workers can do this'; end if;
  select * into r from attendance where worker_id = auth.uid() and work_date = p_date for update;
  if not found then raise exception 'Check in first'; end if;
  if r.check_out_at is not null then raise exception 'You have already checked out'; end if;
  if exists (select 1 from assignments where worker_id = auth.uid() and status = 'in_progress') then
    raise exception 'Complete or report the job in progress before checking out';
  end if;
  update attendance set check_out_at = now(), check_out_lat = p_lat, check_out_lng = p_lng where id = r.id;
end $$;

-- ---------- Login screen: password reset request ---------------------
create or replace function public.request_password_reset(p_employee_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  p_employee_id := left(trim(coalesce(p_employee_id, '')), 64);
  if p_employee_id = '' then return; end if;
  -- Silent when the ID does not exist (no account enumeration) or a request is already pending.
  if exists (select 1 from profiles where lower(employee_id) = lower(p_employee_id))
     and not exists (select 1 from password_reset_requests
                     where lower(employee_id) = lower(p_employee_id) and not handled
                       and created_at > now() - interval '10 minutes') then
    insert into password_reset_requests (employee_id) values (p_employee_id);
  end if;
end $$;

-- ---------- Reminders for approaching jobs ---------------------------
-- Schedule with pg_cron (Database > Extensions > pg_cron), e.g. every 10 minutes:
--   select cron.schedule('job-reminders', '*/10 * * * *', $$select public.notify_upcoming_assignments('Asia/Kolkata')$$);
create or replace function public.notify_upcoming_assignments(p_tz text default 'Asia/Kolkata')
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select * from assignments
    where status in ('assigned','on_the_way') and not reminder_sent
      and ((assignment_date + reporting_time) at time zone p_tz) between now() and now() + interval '60 minutes'
  loop
    insert into notifications (user_id, type, title, body, assignment_id)
    values (r.worker_id, 'reminder', 'Upcoming job',
            r.task_type || ' at ' || r.address || ' – report by ' || to_char(r.reporting_time, 'HH12:MI AM'), r.id);
    update assignments set reminder_sent = true where id = r.id;
    n := n + 1;
  end loop;
  -- Tell the supervisor when a job has not been started 15 minutes after its reporting time.
  for r in
    select a.*, p.full_name as worker_name from assignments a join profiles p on p.id = a.worker_id
    where a.status in ('assigned','on_the_way') and not a.overdue_notified
      and ((a.assignment_date + a.reporting_time) at time zone p_tz) < now() - interval '15 minutes'
  loop
    insert into notifications (user_id, type, title, body, assignment_id)
    values (r.supervisor_id, 'overdue', 'Job overdue',
            r.worker_name || ' has not started ' || r.task_type || ' at ' || r.address ||
            ' (was due ' || to_char(r.reporting_time, 'HH12:MI AM') || ')', r.id);
    update assignments set overdue_notified = true where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Supervisor accounts added from the app ---------------------
-- A main supervisor (created_by is null) can add more supervisors from the app (Edge Function manage-supervisor)
-- and sees only the ones they added. Added supervisors cannot add others.
create or replace function public.is_main_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.supervisors s join public.profiles p on p.id = s.profile_id
    where s.profile_id = auth.uid() and s.created_by is null and p.active and p.role = 'supervisor'
  )
$$;

create or replace function public.list_added_supervisors()
returns table (profile_id uuid, employee_id text, full_name text, phone text, active boolean, worker_count int, open_jobs int)
language sql stable security definer set search_path = public as $$
  select p.id, p.employee_id, p.full_name, p.phone, p.active,
         (select count(w.profile_id)::int from public.workers w join public.profiles wp on wp.id = w.profile_id
           where w.supervisor_id = p.id and wp.active),
         (select count(a.id)::int from public.assignments a
           where a.supervisor_id = p.id and a.status in ('assigned','on_the_way','in_progress'))
  from public.supervisors s join public.profiles p on p.id = s.profile_id
  where public.is_main_supervisor() and s.created_by = auth.uid()
  order by p.created_at, p.employee_id
$$;

-- ---------- Function privileges --------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.auth_role() to authenticated;
grant execute on function public.is_main_supervisor() to authenticated;
grant execute on function public.list_added_supervisors() to authenticated;
grant execute on function public.can_access_assignment(uuid) to authenticated;
grant execute on function public.save_customer(uuid, text, text, text, double precision, double precision, text) to authenticated;
grant execute on function public.set_customer_active(uuid, boolean) to authenticated;
grant execute on function public.get_task_types() to authenticated;
grant execute on function public.add_task_type(text) to authenticated;
grant execute on function public.remove_task_type(text) to authenticated;
grant execute on function public.create_assignment(uuid, text, uuid, text, text, text, double precision, double precision, date, time, text, text, text, int) to authenticated;
grant execute on function public.edit_assignment(uuid, text, uuid, text, text, text, double precision, double precision, date, time, text, text) to authenticated;
grant execute on function public.cancel_assignment(uuid, text, boolean) to authenticated;
grant execute on function public.supervisor_review_job(uuid, text, text) to authenticated;
grant execute on function public.worker_on_the_way(uuid) to authenticated;
grant execute on function public.worker_photos_submitted(uuid, photo_category, int) to authenticated;
grant execute on function public.worker_start_job(uuid, double precision, double precision) to authenticated;
grant execute on function public.worker_complete_job(uuid, completion_outcome, text, double precision, double precision) to authenticated;
grant execute on function public.worker_save_service_report(uuid, jsonb, text, text, text, text, text) to authenticated;
grant execute on function public.worker_check_in(date, double precision, double precision) to authenticated;
grant execute on function public.worker_check_out(date, double precision, double precision) to authenticated;
grant execute on function public.request_password_reset(text) to anon, authenticated;
grant execute on all functions in schema public to service_role;
-- log_update, notify and notify_upcoming_assignments are internal (not callable from the browser).

-- ---------- Private photo storage ------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Object path: <assignment_id>/<after|signature>/<uuid>.jpg (older jobs may also hold before-work photos)
-- Read: worker of the job, the job's supervisor, admin.  Upload: the job's worker while the job is open.
-- No update/delete policies exist, so evidence cannot be overwritten or removed by app users.
drop policy if exists "job photos read" on storage.objects;
create policy "job photos read" on storage.objects for select to authenticated using (
  bucket_id = 'job-photos' and public.can_access_assignment(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "job photos upload" on storage.objects;
create policy "job photos upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'job-photos'
  and exists (
    select 1 from public.assignments a
    where a.id = ((storage.foldername(name))[1])::uuid
      and a.worker_id = (select auth.uid())
      and a.status = 'in_progress'
  )
);

-- ---------- Realtime (in-app notifications) --------------------------
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;
