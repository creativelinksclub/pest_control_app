# PestCare Field – Supervisor & Worker Management App

React + Vite + TypeScript + Tailwind, backed by Supabase (Auth, PostgreSQL, private Storage, Row Level Security).

## 1. Set up the database

1. Create a Supabase project.
2. Open **SQL editor**, paste `supabase/schema.sql` and run it. It creates the tables, the RPC functions that
   perform every job action, the RLS policies, and the private `job-photos` storage bucket with its policies.
3. (Optional, for "upcoming assignment" reminders) enable the `pg_cron` extension and run the
   `cron.schedule(...)` line shown above `notify_upcoming_assignments` in the SQL file. Adjust the time zone there.
4. Authentication > Providers > Email: turn **off** "Confirm email" and **off** public sign-ups
   (accounts are created only by the administrator).

> **Upgrading from the first version?** `schema.sql` is written to be re-run: it drops the old `create_assignment`, `edit_assignment`,
> `cancel_assignment` and `worker_complete_job` signatures, adds the new tables and columns, and keeps existing data.

> Already have tables with these names? Review `schema.sql` first and adapt the names rather than running it blindly.

## 2. Run the app

```bash
cp .env.example .env          # fill in URL, anon key, email domain
npm install
npm run dev
```

Camera capture and GPS need HTTPS in production (localhost is fine for development).

## 3. Create accounts (administrator only)

```bash
cp .env.admin.example .env.admin     # service-role key; keep private, never deploy it
npm run admin -- create --id S001 --name "Asha Rao"   --role supervisor --password "Temp#12345" --phone 9800000000
npm run admin -- create --id W001 --name "Ravi Kumar" --role worker --supervisor S001 --password "Temp#12345"
npm run admin -- requests                                   # pending "forgot password" requests
npm run admin -- reset-password --id W001 --password "New#12345"
npm run admin -- deactivate --id W001                       # or: activate
```

Employee IDs map to an internal login email `<id>@<VITE_EMPLOYEE_EMAIL_DOMAIN>`; users only type the ID.

### Letting supervisors add their own workers (Add Worker button)

Supervisors can add workers from **Workers → Add Worker**. Creating a login needs the service-role key, so this runs in a
Supabase Edge Function (`supabase/functions/create-worker`), never in the browser. One-time setup:

```bash
npm i -g supabase                                  # or: npx supabase ...
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase secrets set EMPLOYEE_EMAIL_DOMAIN=yourcompany.com   # must equal VITE_EMPLOYEE_EMAIL_DOMAIN
supabase functions deploy create-worker
```

The function checks the caller's session on the server, allows only active supervisors, and can only create **workers
under that supervisor** (any role or supervisor sent by the browser is ignored). The supervisor sees the generated
temporary password once and shares it privately; the worker can change it on their Profile page. Supervisor and admin
accounts are still created only with the admin script above.

### Resetting passwords and deactivating workers

On a worker's page, **Login and access** lets a supervisor reset the worker's password, deactivate the worker (the login
is switched off at once and the worker is no longer offered new jobs; history is kept) and reactivate them later. A worker
with open jobs cannot be deactivated until those jobs are cancelled or finished. This runs in a second Edge Function,
`supabase/functions/manage-worker`, which only lets a supervisor manage workers on their own team:

```bash
supabase functions deploy manage-worker
```

### Adding more supervisors

A **main supervisor** (an account created with the admin script or SQL, not from the app) sees a **Supervisor accounts** section on their Profile page. From there they can add supervisors, reset their passwords, and deactivate or reactivate them. A supervisor can only manage the supervisors they added themselves, and added supervisors cannot add others. Each supervisor still sees only their own workers, customers and jobs. A supervisor cannot be deactivated while they have active workers or open jobs. This runs in the `manage-supervisor` Edge Function (it uses the same `EMPLOYEE_EMAIL_DOMAIN` secret as `create-worker`):

```bash
supabase functions deploy manage-supervisor
```

**Short map links.** The "Use link" button on the assign screen also accepts Google short links (`maps.app.goo.gl`, and the `share.google` links from the Share button). A browser cannot open those, so the `resolve-map-link` Edge Function follows the redirects and reads the coordinates. It only works for signed-in supervisors and only ever fetches Google addresses:

```bash
supabase functions deploy resolve-map-link
```

The database side (the `supervisors.created_by` column and the `is_main_supervisor` and `list_added_supervisors` functions) is in `supabase/schema.sql`; run the whole file again on an existing project, it is safe to repeat.

## How the rules are enforced (server side, not just in the UI)

| Rule | Where |
|---|---|
| Real role comes from `profiles`, not the card the user tapped | `AuthContext.signIn` + RLS use `auth_role()` |
| Supervisors only see/manage their own workers and jobs | RLS on `workers`, `assignments`; checks in RPCs |
| Workers only see their own jobs; cannot edit date/location/supervisor | No UPDATE privilege on `assignments`; only RPCs change it |
| Only AFTER photos can be added, and only while the job is in progress | `job_photos_insert` policy, `worker_photos_submitted` |
| Job cannot be completed without an AFTER photo | `worker_complete_job` |
| Photos cannot be deleted or overwritten | No UPDATE/DELETE policy on `job_photos` or `storage.objects` |
| Photos are private; workers/supervisors see only their jobs' photos | Private bucket + storage RLS + signed URLs |
| Audit trail of edits, approvals, cancellations | `job_updates`, written by RPCs |
| Cancelled assignments stay in history | `cancel_assignment` sets status, never deletes |
| A job cannot be completed without a saved service report | `worker_complete_job` checks `service_reports` |
| Service report is editable only while the job is in progress; customer signature stays inside the job's private folder | `worker_save_service_report`, storage policies |
| Customers belong to one supervisor and are invisible to others | RLS on `customers`; `create_assignment` checks ownership |
| Repeating jobs (weekly to yearly, 2-12 visits) become independent jobs with their own photos, report and review | `create_assignment` |
| Attendance is written only by check-in / check-out functions; cannot check out with a job in progress | `worker_check_in`, `worker_check_out` |
| Supervisor is alerted 15 minutes after a job's reporting time if it has not started | `notify_upcoming_assignments` (same cron job as reminders) |

## Job workflow

`assigned` → (`on_the_way`) → `in_progress` (START JOB, no photos needed) → `awaiting_review` (COMPLETE JOB, needs AFTER photos and a service report). Reporting a problem such as Customer Unavailable needs only a note, never photos. A job's map location is optional.
→ `completed` (supervisor approves). A supervisor can instead request more photos (back to `in_progress`), or flag an issue for Admin.
A worker who selects Unable to Complete / Customer Unavailable / Other Issue sets `issue_reported`; the supervisor can re-open or cancel.

## Features added in this version

- **Customers** (supervisor): saved sites with phone, address, map pin and notes; archive/restore; visit history; pick one when assigning a task.
- **Service report** (worker): areas treated, chemicals and quantities, findings, recommendations and the customer's signature drawn on the phone.
  Supervisors review it on the job page; use **Print / PDF** to save a copy (the browser's print dialog offers "Save as PDF").
- **Repeating and urgent jobs**: weekly, monthly, quarterly or yearly series; cancel one visit or all later visits; urgent flag; overdue badges and alerts.
- **Navigation and calls**: Directions opens Google Maps; the customer's number is tap-to-call.
- **Attendance**: daily check-in / check-out with location for workers; supervisors see who is on duty and 30-day hours per worker.
- **Dashboard**: workers on duty, overdue count, needs-attention list, last-7-days chart and today's status breakdown.

## Notes

- Maps use Leaflet + OpenStreetMap tiles (no API key). Address search uses the public Nominatim service (light use only);
  swap in a commercial geocoder for heavy use.
- There is no Admin UI by design; the admin script and the Supabase dashboard cover that role. Supervisors can add workers themselves (see section 3).

## Deploy (get a shareable link)

The app is a static site, so any static host works. SPA routing config is included for Vercel (`vercel.json`) and Netlify (`netlify.toml`).

1. Push this folder to a GitHub repository (`.env` and `.env.admin` are git-ignored).
2. Import the repo in Vercel or Netlify. Build command `npm run build`, output directory `dist`.
3. Add these environment variables in the host's settings: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_EMPLOYEE_EMAIL_DOMAIN`.
4. Deploy. The host gives you an `https://` link. HTTPS is required for the phone camera and GPS.
5. Never add the service-role key to the host; it is only for `scripts/admin.mjs` on your own computer.

## Updating an existing Supabase project

`supabase/schema.sql` is safe to run again. After pulling a new version, paste it into the SQL Editor and run it once. Recent changes that need it: **customer name and phone are compulsory** when assigning a job, and **supervisors keep their own list of task types** (add or remove them from the Assign Task page; choosing **Other** requires a description). Both are enforced in the database as well as the form.
