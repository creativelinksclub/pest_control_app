# PestCare Field: handover guide

This is for whoever runs the app after delivery (the client or their office manager).

## What it is
A web app for a pest-control company. Supervisors assign jobs and review finished work. Workers open the job on their phone, start the job, take after photos, fill in the service report and complete it. If no one is home they report that instead, with no photos needed. The map location on a job is optional.

## The accounts that run it (the client should own all three)
| Service | What it does | Cost |
|---|---|---|
| Supabase | The database, logins and photo storage | Free plan pauses after a week of no use and has no backups. Use the Pro plan for a business (about $25 a month). |
| Cloudflare Pages | Serves the website | Free |
| GitHub | Holds the code. A change to the code redeploys the site automatically | Free |

Keep the logins for these three in a password manager. Do not share the Supabase service-role key with anyone, and never put it in the code or on GitHub.

## Daily use
- **Add a worker:** Workers, then Add worker. Give the worker the Employee ID and the temporary password shown once. The worker should change it on their Profile page.
- **Worker forgot their password:** Workers, open the worker, then Reset password.
- **A worker leaves:** Workers, open the worker, then Deactivate worker. They cannot sign in any more, and their old jobs and photos stay. If they still have open jobs, cancel those first.
- **Add another supervisor:** Profile, then Supervisor accounts, then Add supervisor. Only the main supervisor account (the one you were handed) sees this. Each supervisor has their own workers and jobs and cannot see anyone else's. Supervisors you add can reset passwords for the workers they add, but cannot add supervisors. You can reset their password or deactivate them from the same place; deactivating is refused while they still have active workers or open jobs.
- **Add a pest type:** Assign Task, then Add or remove task types.

## Every week (5 minutes)
1. Open the site and sign in. If Supabase paused the project, open the Supabase dashboard and click Restore.
2. In Supabase, open Storage and check how much space photos use (the free plan has 1 GB).
3. If you are on the free plan, export the data: Supabase, then Table Editor, then export the tables `assignments`, `profiles`, `service_reports`. (Paid plans make backups for you.)

## Things the app does not do
- No email password reset. Passwords are reset by a supervisor.
- A supervisor sees only their own workers and jobs.
- Only a main supervisor can add supervisors. If every supervisor account is lost, a developer must create one with the admin script.
- Old photos and records are never deleted automatically. Decide how long to keep them. Tell workers that the app records their location when they check in, start and complete a job.

## If something stops working
1. The site does not load: check Cloudflare Pages, then Deployments, for a failed build.
2. Everyone gets "Incorrect Employee ID or password": the Supabase project is probably paused. Restore it in the Supabase dashboard.
3. Adding a worker fails: open Supabase, then Edge Functions, and check that `create-worker`, `manage-worker` and `manage-supervisor` and `resolve-map-link` are listed as active, and that the secret `EMPLOYEE_EMAIL_DOMAIN` still exists.
4. Reminders stop: Supabase, then Database, then Cron jobs, should list `job-reminders` as active.
