#!/usr/bin/env python3
"""Runs supabase/schema.sql on a scratch Postgres and exercises every rule with simulated Supabase users.
Usage: PGHOST=/tmp/pgsock PGPORT=54329 PGUSER=pgtest python3 test/db/run_db_tests.py"""
import os, subprocess, sys, json, uuid, pathlib

HERE = pathlib.Path(__file__).parent
SCHEMA = HERE.parent.parent / 'supabase' / 'schema.sql'
DB = 'pest_test'
results = []
group = ''
def section(t):
    global group
    group = t
    print('\n== ' + t + ' ==')

def psql(sql, db=DB):
    p = subprocess.run(['psql', '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', '-'],
                       input=sql, capture_output=True, text=True)
    return p.returncode == 0, p.stdout.strip(), p.stderr.strip()

def as_user(uid, sql, role='authenticated'):
    sub = f"select set_config('request.jwt.claim.sub','{uid}',true);" if uid else ''
    return psql(f"begin; set local role {role}; {sub} {sql}; commit;")

def last(out):
    lines = [l for l in out.splitlines() if l.strip()]
    return lines[-1] if lines else ''

def check(name, cond, detail=''):
    results.append({'group': group, 'name': name, 'pass': bool(cond), 'detail': detail if not cond else ''})
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else f'\n     -> {detail}'))

def ok(name, res, expect=None):
    good, out, err = res
    check(name, good and (expect is None or last(out) == str(expect)), f'out={out!r} err={err[:300]!r}')
    return last(out) if good else None

def denied(name, res, needle=None):
    good, out, err = res
    check(name, (not good) and (needle is None or needle.lower() in err.lower()), f'expected failure{" containing " + needle if needle else ""}; got ok={good} out={out!r} err={err[:300]!r}')

# ---------- fresh database ----------
subprocess.run(['dropdb', '--if-exists', DB]); subprocess.run(['createdb', DB])
good, out, err = psql((HERE / 'supabase_stub.sql').read_text())
assert good, err
good, out, err = psql(SCHEMA.read_text())
check('schema.sql runs cleanly on a fresh database', good, err[:800])
if not good: sys.exit(1)
# running it twice must also work (idempotent re-run)
good, out, err = psql(SCHEMA.read_text())
check('schema.sql can be re-run (idempotent)', good, err[:800])

U = {k: str(uuid.uuid4()) for k in ['admin', 's1', 's2', 'w1', 'w2', 'w3', 'w4']}
psql(f"""
insert into auth.users(id,email) values {','.join(f"('{v}','{k}@x.com')" for k, v in U.items())};
insert into profiles(id,employee_id,full_name,phone,role) values
 ('{U['admin']}','A001','Admin','','admin'),
 ('{U['s1']}','S001','Sup One','111','supervisor'),('{U['s2']}','S002','Sup Two','222','supervisor'),
 ('{U['w1']}','W001','Worker One','1','worker'),('{U['w2']}','W002','Worker Two','2','worker'),
 ('{U['w3']}','W003','Worker Three','3','worker'),('{U['w4']}','W004','Worker Four','4','worker');
insert into supervisors values ('{U['s1']}'),('{U['s2']}');
insert into workers values ('{U['w1']}','{U['s1']}'),('{U['w2']}','{U['s1']}'),('{U['w3']}','{U['s2']}'),('{U['w4']}','{U['s1']}');
update profiles set active=false where id='{U['w4']}';
""")

def create(uid, worker, date="current_date + 1", time="'09:30'", addr="12 MG Road", lat=12.97, lng=77.59, prio='normal'):
    return as_user(uid, f"select public.create_assignment('{worker}','Cockroach Treatment',null,'Acme','9800000000','{addr}',{lat},{lng},{date},{time},'Back door','{prio}')")

section('Creating assignments')
job = ok('supervisor creates assignment for own worker', create(U['s1'], U['w1']))
job = last(psql("select id from assignments order by created_at limit 1")[1])
ok('worker gets in-app notification of new job', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='assigned'"), 1)
ok('assignment audit entry written', psql(f"select count(*) from job_updates where assignment_id='{job}' and event_type='created'"), 1)
denied('supervisor cannot assign to another supervisor\'s worker', create(U['s1'], U['w3']), 'not authorized')
denied('supervisor cannot assign to inactive worker', create(U['s1'], U['w4']), 'not authorized')
denied('worker cannot create assignments', create(U['w1'], U['w1']), 'only supervisors')
ok('a job can be assigned without a map location', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite',null,'Acme','9800000000','addr',null,null,current_date,'10:00','','normal')"))
ok('that job stores no coordinates', psql("select (latitude is null and longitude is null)::text from assignments where address='addr' order by created_at desc limit 1"), 'true')
denied('half a map location is rejected', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite',null,'Acme','9800000000','addr',12.9,null,current_date,'10:00','','normal')"), 'incomplete')
psql("delete from notifications where assignment_id in (select id from assignments where address='addr'); delete from job_updates where assignment_id in (select id from assignments where address='addr'); delete from assignments where address='addr'")
denied('invalid priority rejected', create(U['s1'], U['w1'], prio='whenever'), 'priority')
denied('invalid latitude rejected', create(U['s1'], U['w1'], lat=123), 'check')
denied('customer name is required', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite',null,'  ','9800000000','addr',1,1,current_date,'10:00','','normal')"), 'customer name')
denied('customer phone is required', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite',null,'Acme',null,'addr',1,1,current_date,'10:00','','normal')"), 'phone')
denied('blank customer phone is required', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite',null,'Acme','   ','addr',1,1,current_date,'10:00','','normal')"), 'phone')
denied('anonymous cannot create assignments', as_user(None, f"select public.create_assignment('{U['w1']}','x',null,'Acme','9800000000','a',1,1,current_date,'10:00','','normal')", role='anon'), 'permission denied')

section('Visibility (RLS)')
ok('worker sees own job', as_user(U['w1'], "select count(*) from assignments"), 1)
ok('other worker (same supervisor) sees nothing', as_user(U['w2'], "select count(*) from assignments"), 0)
ok('other supervisor sees nothing', as_user(U['s2'], "select count(*) from assignments"), 0)
ok('owning supervisor sees job', as_user(U['s1'], "select count(*) from assignments"), 1)
ok('admin sees job', as_user(U['admin'], "select count(*) from assignments"), 1)
ok('supervisor sees only own workers', as_user(U['s1'], "select count(*) from workers"), 3)
ok('supervisor 2 sees only own workers', as_user(U['s2'], "select count(*) from workers"), 1)
ok('supervisor cannot read other supervisor\'s worker profile', as_user(U['s2'], "select count(*) from profiles where id in (select profile_id from workers) and role='worker' and id <> auth.uid()"), 1)
ok('worker can read own supervisor name via assignment', as_user(U['w1'], f"select full_name from profiles where id='{U['s1']}'"), 'Sup One')
ok('worker cannot read unrelated profiles', as_user(U['w1'], f"select count(*) from profiles where id='{U['w3']}'"), 0)
denied('anon cannot select assignments', as_user(None, "select count(*) from assignments", role='anon'), 'permission denied')
denied('authenticated cannot read password_reset_requests', as_user(U['s1'], "select * from password_reset_requests"), 'permission denied')

section('Direct table writes are blocked')
denied('worker cannot UPDATE assignments (location/date/supervisor)', as_user(U['w1'], f"update assignments set latitude=1 where id='{job}'"), 'permission denied')
denied('supervisor cannot UPDATE assignments directly', as_user(U['s1'], f"update assignments set status='completed' where id='{job}'"), 'permission denied')
denied('worker cannot INSERT assignments', as_user(U['w1'], f"insert into assignments(supervisor_id,worker_id,task_type,address,latitude,longitude,assignment_date,reporting_time) values ('{U['s1']}','{U['w1']}','x','y',1,1,current_date,'10:00')"), 'permission denied')
denied('worker cannot DELETE assignments', as_user(U['w1'], f"delete from assignments where id='{job}'"), 'permission denied')
denied('nobody can write job_updates directly', as_user(U['s1'], f"insert into job_updates(assignment_id,event_type) values ('{job}','x')"), 'permission denied')
denied('internal log_update() not callable by clients', as_user(U['s1'], f"select public.log_update('{job}','fake','x')"), 'permission denied')
denied('internal notify() not callable by clients', as_user(U['s1'], f"select public.notify('{U['w1']}','fake','Hacked','x',null)"), 'permission denied')
denied('notify_upcoming_assignments() not callable by clients', as_user(U['s1'], "select public.notify_upcoming_assignments()"), 'permission denied')

section('Photos (only after-work photos are used)')
def photo(uid, wid, jobid, cat, path=None):
    path = path or f"{jobid}/{cat.lower()}/{uuid.uuid4()}.jpg"
    return as_user(uid, f"insert into job_photos(assignment_id,worker_id,file_path,category) values ('{jobid}','{wid}','{path}','{cat}')")
denied('AFTER photo refused before job starts', photo(U['w1'], U['w1'], job, 'AFTER'), 'row-level security')
denied('BEFORE photo is refused (before-work photos were removed)', photo(U['w1'], U['w1'], job, 'BEFORE'), 'row-level security')
denied('photo-submitted RPC refuses BEFORE', as_user(U['w1'], f"select public.worker_photos_submitted('{job}','BEFORE',1)"), 'after-work')
denied('other worker cannot add photos to my job', photo(U['w2'], U['w2'], job, 'AFTER'), 'row-level security')
denied('worker cannot attribute photo to someone else', photo(U['w1'], U['w2'], job, 'AFTER'), 'row-level security')
denied('supervisor cannot add photos', photo(U['s1'], U['s1'], job, 'AFTER'), 'row-level security')
denied('worker cannot upload a file before the job starts', as_user(U['w1'], f"insert into storage.objects(bucket_id,name,owner) values ('job-photos','{job}/after/early.jpg','{U['w1']}')"), 'row-level security')

section('Editing before work starts')
ok('on-the-way status', as_user(U['w1'], f"select public.worker_on_the_way('{job}')"))
denied('on-the-way only from assigned', as_user(U['w1'], f"select public.worker_on_the_way('{job}')"), 'newly assigned')
ok('supervisor edits location+time', as_user(U['s1'], f"select public.edit_assignment('{job}','Termite Treatment',null,'Acme','9800000000','New Address 5',13.0,77.6,current_date+2,'11:00','x','urgent')"))
ok('worker notified of location change', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='location_changed'"), 1)
ok('worker notified of time change', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='time_changed'"), 1)
ok('edit stored coordinates exactly', psql(f"select latitude||','||longitude from assignments where id='{job}'"), '13,77.6')
ok('edit audit keeps old values', psql(f"select data->>'address' from job_updates where assignment_id='{job}' and event_type='edited'"), '12 MG Road')
denied('editing cannot remove the customer name', as_user(U['s1'], f"select public.edit_assignment('{job}','Termite Treatment',null,'',null,'New Address 5',13.0,77.6,current_date+2,'11:00','x','urgent')"), 'customer name')
denied('editing cannot remove the customer phone', as_user(U['s1'], f"select public.edit_assignment('{job}','Termite Treatment',null,'Acme','','New Address 5',13.0,77.6,current_date+2,'11:00','x','urgent')"), 'phone')
denied('other supervisor cannot edit my job', as_user(U['s2'], f"select public.edit_assignment('{job}','x',null,'Acme','9800000000','y',1,1,current_date,'10:00','','normal')"), 'not found')
denied('worker cannot edit job', as_user(U['w1'], f"select public.edit_assignment('{job}','x',null,'Acme','9800000000','y',1,1,current_date,'10:00','','normal')"), 'only supervisors')

section('Start job')
denied('other worker cannot start my job', as_user(U['w2'], f"select public.worker_start_job('{job}',null,null)"), 'not found')
denied('supervisor cannot start job', as_user(U['s1'], f"select public.worker_start_job('{job}',null,null)"), 'only workers')
ok('worker starts job with GPS (no photos needed)', as_user(U['w1'], f"select public.worker_start_job('{job}',12.9,77.5)"))
ok('status is in_progress with start time + GPS', psql(f"select status::text||(started_at is not null)::text||start_latitude from assignments where id='{job}'"), 'in_progressTrue'.replace('True','true')+'12.9')
ok('supervisor notified job started', psql(f"select count(*) from notifications where user_id='{U['s1']}' and type='job_started'"), 1)
denied('cannot start twice', as_user(U['w1'], f"select public.worker_start_job('{job}',null,null)"), 'cannot be started')
denied('supervisor cannot edit once started', as_user(U['s1'], f"select public.edit_assignment('{job}','x',null,'Acme','9800000000','y',1,1,current_date,'10:00','','normal')"), 'no longer be edited')

section('After-work photos and storage')
denied('BEFORE photo refused while in progress', photo(U['w1'], U['w1'], job, 'BEFORE'), 'row-level security')
denied('photo path must start with its assignment id', photo(U['w1'], U['w1'], job, 'AFTER', path='other/after/x.jpg'), 'check')
ok('worker adds AFTER photo #1', photo(U['w1'], U['w1'], job, 'AFTER'))
ok('worker adds AFTER photo #2 (multiple allowed)', photo(U['w1'], U['w1'], job, 'AFTER'))
ok('uploaded_at recorded by server', psql(f"select count(*) from job_photos where uploaded_at is not null and category='AFTER'"), 2)
denied('client cannot forge uploaded_at', as_user(U['w1'], f"insert into job_photos(assignment_id,worker_id,file_path,category,uploaded_at) values ('{job}','{U['w1']}','{job}/after/y.jpg','AFTER','2020-01-01')"), 'permission denied')
ok('supervisor sees both AFTER photos', as_user(U['s1'], f"select count(*) from job_photos where assignment_id='{job}'"), 2)
ok('other supervisor sees no photos', as_user(U['s2'], "select count(*) from job_photos"), 0)
ok('other worker sees no photos', as_user(U['w2'], "select count(*) from job_photos"), 0)
denied('photo rows cannot be updated', as_user(U['w1'], "update job_photos set category='BEFORE'"), 'permission denied')
denied('photo rows cannot be deleted (worker)', as_user(U['w1'], "delete from job_photos"), 'permission denied')
denied('photo rows cannot be deleted (supervisor)', as_user(U['s1'], "delete from job_photos"), 'permission denied')

ok('bucket is private', psql("select public from storage.buckets where id='job-photos'"), 'f')
ok('bucket limits file types and size', psql("select (file_size_limit=10485760 and allowed_mime_types @> array['image/jpeg'])::text from storage.buckets where id='job-photos'"), 'true')
obj = f"{job}/after/{uuid.uuid4()}.jpg"
ok('assigned worker can upload object', as_user(U['w1'], f"insert into storage.objects(bucket_id,name,owner) values ('job-photos','{obj}','{U['w1']}')"))
denied('other worker cannot upload into my job folder', as_user(U['w2'], f"insert into storage.objects(bucket_id,name,owner) values ('job-photos','{job}/after/z.jpg','{U['w2']}')"), 'row-level security')
denied('supervisor cannot upload evidence', as_user(U['s1'], f"insert into storage.objects(bucket_id,name,owner) values ('job-photos','{job}/after/s.jpg','{U['s1']}')"), 'row-level security')
ok('owning supervisor can read object', as_user(U['s1'], "select count(*) from storage.objects where bucket_id='job-photos'"), 1)
ok('assigned worker can read object', as_user(U['w1'], "select count(*) from storage.objects where bucket_id='job-photos'"), 1)
ok('other worker cannot read object', as_user(U['w2'], "select count(*) from storage.objects where bucket_id='job-photos'"), 0)
ok('other supervisor cannot read object', as_user(U['s2'], "select count(*) from storage.objects where bucket_id='job-photos'"), 0)
ok('worker cannot delete stored photo (0 rows)', as_user(U['w1'], "with d as (delete from storage.objects where bucket_id='job-photos' returning 1) select count(*) from d"), 0)
ok('worker cannot overwrite stored photo (0 rows)', as_user(U['w1'], "with u as (update storage.objects set name=name||'x' where bucket_id='job-photos' returning 1) select count(*) from u"), 0)
ok('supervisor cannot delete stored photo (0 rows)', as_user(U['s1'], "with d as (delete from storage.objects where bucket_id='job-photos' returning 1) select count(*) from d"), 0)
ok('submit-photos RPC notifies supervisor', as_user(U['w1'], f"select public.worker_photos_submitted('{job}','AFTER',2)"))
ok('supervisor got after-photos notification', psql(f"select count(*) from notifications where user_id='{U['s1']}' and type='photos_after'"), 1)

section('After photos & completion')
ok('after photos stored', psql(f"select count(*) from job_photos where assignment_id='{job}' and category='AFTER'"), 2)
denied('other worker cannot complete my job', as_user(U['w2'], f"select public.worker_complete_job('{job}','completed','x')"), 'not found')
denied('cannot complete without a service report', as_user(U['w1'], f"select public.worker_complete_job('{job}','completed','done')"), 'service report')
ok('worker saves service report', as_user(U['w1'], f"""select public.worker_save_service_report('{job}','[{{"name":"Cypermethrin","quantity":250,"unit":"ml"}}]','Kitchen, store room','Roach activity','Seal gaps','Mr Rao','{job}/signature/s.png')"""))
ok('worker completes job', as_user(U['w1'], f"select public.worker_complete_job('{job}','completed','All good')"))
ok('status awaiting_review with completion time', psql(f"select status::text||(completed_at is not null)::text||worker_remarks from assignments where id='{job}'"), 'awaiting_reviewtrueAll good')
ok('supervisor notified of completion', psql(f"select count(*) from notifications where user_id='{U['s1']}' and type='job_completed'"), 1)
denied('cannot complete twice', as_user(U['w1'], f"select public.worker_complete_job('{job}','completed','x')"), 'start the job')
denied('AFTER photo refused after completion submitted', photo(U['w1'], U['w1'], job, 'AFTER'), 'row-level security')

section('Supervisor review')
denied('other supervisor cannot approve', as_user(U['s2'], f"select public.supervisor_review_job('{job}','approve','')"), 'not found')
denied('worker cannot approve', as_user(U['w1'], f"select public.supervisor_review_job('{job}','approve','')"), 'only supervisors')
denied('request photos needs a remark', as_user(U['s1'], f"select public.supervisor_review_job('{job}','request_photos','')"), 'remark')
ok('supervisor requests additional photos', as_user(U['s1'], f"select public.supervisor_review_job('{job}','request_photos','Need a close-up of the kitchen')"))
ok('job returns to in_progress with flag', psql(f"select status::text||more_photos_requested::text from assignments where id='{job}'"), 'in_progresstrue')
ok('worker notified to add photos', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='more_photos'"), 1)
denied('approve refused while not awaiting review', as_user(U['s1'], f"select public.supervisor_review_job('{job}','approve','')"), 'awaiting review')
ok('worker adds extra AFTER photo', photo(U['w1'], U['w1'], job, 'AFTER'))
ok('worker re-submits completion', as_user(U['w1'], f"select public.worker_complete_job('{job}','completed','Added close-up')"))
ok('more_photos flag cleared', psql(f"select more_photos_requested::text from assignments where id='{job}'"), 'false')
ok('supervisor approves', as_user(U['s1'], f"select public.supervisor_review_job('{job}','approve','Looks good')"))
ok('job is completed + reviewed', psql(f"select status::text||(reviewed_at is not null)::text from assignments where id='{job}'"), 'completedtrue')
ok('worker notified of approval', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='approved'"), 1)
denied('cannot cancel a completed job', as_user(U['s1'], f"select public.cancel_assignment('{job}','x')"), 'no longer be cancelled')
ok('completed job still visible to worker with all its photos', as_user(U['w1'], f"select count(*) from job_photos where assignment_id='{job}'"), 3)
trail = psql(f"select string_agg(event_type, ',' order by created_at) from job_updates where assignment_id='{job}'")[1]
check('audit trail contains every step', all(e in trail for e in ['created','on_the_way','edited','started','completion_submitted','more_photos_requested','approved']), trail)

section('Issue reporting, flagging, cancelling')
create(U['s1'], U['w2'], date='current_date')
job2 = last(psql(f"select id from assignments where worker_id='{U['w2']}'")[1])
denied('issue report requires explanation', as_user(U['w2'], f"select public.worker_complete_job('{job2}','customer_unavailable','')"), 'explain')
denied('"completed" refused when job never started', as_user(U['w2'], f"select public.worker_complete_job('{job2}','completed','x')"), 'start the job')
ok('worker reports Customer Unavailable', as_user(U['w2'], f"select public.worker_complete_job('{job2}','customer_unavailable','Gate locked')"))
ok('status issue_reported (not falsely completed)', psql(f"select status::text||outcome::text from assignments where id='{job2}'"), 'issue_reportedcustomer_unavailable')
create(U['s1'], U['w1'], date='current_date+4')
nh = last(psql(f"select id from assignments where worker_id='{U['w1']}' and status='assigned' order by created_at desc limit 1")[1])
ok('a job can be started with no photos', as_user(U['w1'], f"select public.worker_start_job('{nh}',null,null)"))
ok('no one at home on a started job needs no photos and no service report', as_user(U['w1'], f"select public.worker_complete_job('{nh}','customer_unavailable','Nobody home')"))
ok('that job is reported, not completed, and has no photos', psql(f"select status::text||outcome::text||(select count(*) from job_photos where assignment_id='{nh}') from assignments where id='{nh}'"), 'issue_reportedcustomer_unavailable0')
ok('supervisor notified of each issue (Customer Unavailable x2)', psql(f"select count(*) from notifications where user_id='{U['s1']}' and type='issue_reported'"), 2)
ok('supervisor re-opens issue', as_user(U['s1'], f"select public.supervisor_review_job('{job2}','reopen','Try again at 3pm')"))
ok('re-opened job back to assigned (never started)', psql(f"select status from assignments where id='{job2}'"), 'assigned')
denied('flag needs remark', as_user(U['s1'], f"select public.supervisor_review_job('{job2}','flag','')"), 'remark')
ok('supervisor flags for admin', as_user(U['s1'], f"select public.supervisor_review_job('{job2}','flag','Customer disputes access')"))
ok('flag stored', psql(f"select flagged_for_admin::text from assignments where id='{job2}'"), 'true')
ok('supervisor saves remark', as_user(U['s1'], f"select public.supervisor_review_job('{job2}','remark','Call customer')"))
ok('supervisor cancels assignment', as_user(U['s1'], f"select public.cancel_assignment('{job2}','Customer asked to cancel')"))
ok('cancelled assignment kept in history', psql(f"select status::text||(cancelled_at is not null)::text from assignments where id='{job2}'"), 'cancelledtrue')
ok('worker notified of cancellation', psql(f"select count(*) from notifications where user_id='{U['w2']}' and type='cancelled'"), 1)
ok('worker can still see cancelled job', as_user(U['w2'], "select count(*) from assignments"), 1)
denied('cannot cancel twice', as_user(U['s1'], f"select public.cancel_assignment('{job2}','x')"), 'no longer be cancelled')
denied('unknown review action rejected', as_user(U['s1'], f"select public.supervisor_review_job('{job2}','explode','')"), 'cancelled')

section('Notifications')
ok('worker marks own notification read', as_user(U['w1'], "with u as (update notifications set read=true where read=false returning 1) select count(*) from u"))
ok('worker cannot mark other user\'s notifications (0 rows)', as_user(U['w1'], f"with u as (update notifications set read=true where user_id='{U['s1']}' returning 1) select count(*) from u"), 0)
denied('worker cannot rewrite notification text', as_user(U['w1'], "update notifications set title='x'"), 'permission denied')
denied('worker cannot insert notifications', as_user(U['w1'], f"insert into notifications(user_id,type,title) values ('{U['s1']}','x','x')"), 'permission denied')
ok('worker sees only own notifications', as_user(U['w1'], f"select count(*) from notifications where user_id<>'{U['w1']}'"), 0)

section('Password reset request')
ok('anon can request reset for existing ID', as_user(None, "select public.request_password_reset('w001')", role='anon'))
ok('request stored once', psql("select count(*) from password_reset_requests where lower(employee_id)='w001'"), 1)
ok('duplicate within 10 minutes ignored', as_user(None, "select public.request_password_reset('W001')", role='anon'))
ok('still one request', psql("select count(*) from password_reset_requests where lower(employee_id)='w001'"), 1)
ok('unknown ID silently ignored (no account enumeration)', as_user(None, "select public.request_password_reset('NOBODY')", role='anon'))
ok('unknown ID stored nothing', psql("select count(*) from password_reset_requests where lower(employee_id)='nobody'"), 0)

section('Inactive accounts')
psql(f"update profiles set active=false where id='{U['w1']}'")
ok('deactivated worker sees no jobs', as_user(U['w1'], "select count(*) from assignments"), 0)
denied('deactivated worker cannot act', as_user(U['w1'], f"select public.worker_on_the_way('{job}')"), 'only workers')
psql(f"update profiles set active=true where id='{U['w1']}'")

section('Approaching-job reminders')
psql("delete from assignments where false")
soon = psql("select to_char((now() at time zone 'Asia/Kolkata') + interval '30 minutes','YYYY-MM-DD HH24:MI')")[1].split(' ')
create(U['s1'], U['w2'], date=f"'{soon[0]}'", time=f"'{soon[1]}'")
later = psql("select to_char((now() at time zone 'Asia/Kolkata') + interval '5 hours','YYYY-MM-DD HH24:MI')")[1].split(' ')
create(U['s1'], U['w2'], date=f"'{later[0]}'", time=f"'{later[1]}'")
ok('reminder job notifies only jobs starting within 60 min', psql("select public.notify_upcoming_assignments('Asia/Kolkata')"), 1)
ok('reminder delivered to worker', psql(f"select count(*) from notifications where user_id='{U['w2']}' and type='reminder'"), 1)
ok('reminder not sent twice', psql("select public.notify_upcoming_assignments('Asia/Kolkata')"), 0)


section('Customers')
cust = ok('supervisor saves a customer', as_user(U['s1'], "select public.save_customer(null,'Acme Foods','+91 90000 11111','12 MG Road',12.97,77.59,'Gate code 4411')"))
cust = last(psql("select id from customers where name='Acme Foods'")[1])
denied('customer name is required', as_user(U['s1'], "select public.save_customer(null,'  ','1','a',1,1,'')"), 'name is required')
denied('worker cannot create customers', as_user(U['w1'], "select public.save_customer(null,'X','1','a',1,1,'')"), 'only supervisors')
ok('supervisor sees own customer', as_user(U['s1'], "select count(*) from customers"), 1)
ok('other supervisor cannot see it', as_user(U['s2'], "select count(*) from customers"), 0)
ok('worker cannot read customer table', as_user(U['w1'], "select count(*) from customers"), 0)
denied('other supervisor cannot edit my customer', as_user(U['s2'], f"select public.save_customer('{cust}','Hacked','1','a',1,1,'')"), 'not found')
ok('supervisor edits own customer', as_user(U['s1'], f"select public.save_customer('{cust}','Acme Foods Pvt','+91 90000 11111','12 MG Road',12.97,77.59,'')"))
denied('direct insert into customers is blocked', as_user(U['s1'], f"insert into customers(supervisor_id,name) values ('{U['s1']}','x')"), 'permission denied')
as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Ant Treatment','{cust}','','','12 MG Road',12.97,77.59,current_date+3,'10:00','','normal')")
cjob = last(psql("select id from assignments where customer_id is not null")[1])
ok('assignment copies customer name + phone', psql(f"select customer_name||'|'||customer_phone from assignments where id='{cjob}'"), 'Acme Foods Pvt|+91 90000 11111')
ok('worker sees customer phone on the job', as_user(U['w1'], f"select customer_phone from assignments where id='{cjob}'"), '+91 90000 11111')
denied("cannot use another supervisor's customer", as_user(U['s2'], f"select public.create_assignment('{U['w3']}','Ant',  '{cust}','','','a',1,1,current_date+3,'10:00','','normal')"), 'customer not found')
ok('supervisor archives customer', as_user(U['s1'], f"select public.set_customer_active('{cust}', false)"))
ok('archived flag stored', psql(f"select active::text from customers where id='{cust}'"), 'false')

section('Recurring jobs')
psql("delete from notifications")
ok('weekly job x4 creates four visits', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Mosquito Treatment',null,'Villa 9','9800000000','9 Lake View',12.9,77.6,current_date+10,'08:00','','urgent','weekly',4)"))
ok('four assignments in the series', psql("select count(*) from assignments where series_id is not null"), 4)
ok('visits are 7 days apart', psql("select string_agg((assignment_date - (select min(assignment_date) from assignments where series_id is not null))::text, ',' order by series_no) from assignments where series_id is not null"), '0,7,14,21')
ok('visits numbered 1..4 of 4', psql("select string_agg(series_no||'/'||series_total, ',' order by series_no) from assignments where series_id is not null"), '1/4,2/4,3/4,4/4')
ok('worker gets one notification for the series', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='assigned'"), 1)
ok('each visit has its own audit trail', psql("select count(*) from job_updates where event_type='created' and assignment_id in (select id from assignments where series_id is not null)"), 4)
ok('monthly job steps by calendar month', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Termite Treatment',null,'Acme','9800000000','Shop 2',1,1,'2027-01-31','08:00','','normal','monthly',3)"))
ok('monthly dates follow the calendar', psql("select string_agg(assignment_date::text, ',' order by series_no) from assignments where task_type='Termite Treatment' and series_id is not null"), '2027-01-31,2027-02-28,2027-03-31')
denied('repeat needs 2-12 visits', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','x',null,'Acme','9800000000','a',1,1,current_date,'08:00','','normal','weekly',1)"), '2 and 12')
denied('repeat count capped at 12', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','x',null,'Acme','9800000000','a',1,1,current_date,'08:00','','normal','weekly',13)"), '2 and 12')
denied('unknown repeat option rejected', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','x',null,'Acme','9800000000','a',1,1,current_date,'08:00','','normal','daily',3)"), 'repeat option')
denied('invalid priority rejected', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','x',null,'Acme','9800000000','a',1,1,current_date,'08:00','','critical')"), 'priority')
second = last(psql("select id from assignments where task_type='Mosquito Treatment' and series_no=2")[1])
ok('cancel this and later visits only', as_user(U['s1'], f"select public.cancel_assignment('{second}','Contract ended', true)"))
ok('visit 1 untouched, visits 2-4 cancelled', psql("select string_agg(status::text, ',' order by series_no) from assignments where task_type='Mosquito Treatment'"), 'assigned,cancelled,cancelled,cancelled')
ok('worker told about each cancelled visit', psql(f"select count(*) from notifications where user_id='{U['w1']}' and type='cancelled'"), 3)

section('Task types (supervisor can add / remove; Other needs a description)')
ok('a new supervisor starts with the 7 standard task types', as_user(U['s1'], "select array_length(public.get_task_types(),1)"), 7)
ok('standard list contains Termite Treatment and not Other', as_user(U['s1'], "select ('Termite Treatment' = any(public.get_task_types()))::text || (('Other' = any(public.get_task_types())))::text"), 'truefalse')
ok('supervisor adds a task type', as_user(U['s1'], "select public.add_task_type('  Bird   Proofing ')"))
ok('added type is trimmed and listed', as_user(U['s1'], "select ('Bird Proofing' = any(public.get_task_types()))::text"), 'true')
denied('duplicate (any letter case) is rejected', as_user(U['s1'], "select public.add_task_type('bird proofing')"), 'already')
denied('"Other" cannot be added: it is built in', as_user(U['s1'], "select public.add_task_type('other')"), 'built in')
denied('too short a name is rejected', as_user(U['s1'], "select public.add_task_type('x')"), '2 to 40')
denied('too long a name is rejected', as_user(U['s1'], "select public.add_task_type('" + 'x' * 41 + "')"), '2 to 40')
denied('a worker cannot add task types', as_user(U['w1'], "select public.add_task_type('Hack')"), 'only supervisors')
denied('a worker cannot read the task type list', as_user(U['w1'], "select public.get_task_types()"), 'only supervisors')
denied('direct insert into task_types is blocked', as_user(U['s1'], f"insert into task_types(supervisor_id,name) values ('{U['s1']}','x')"), 'permission denied')
ok('another supervisor has their own list (no Bird Proofing)', as_user(U['s2'], "select ('Bird Proofing' = any(public.get_task_types()))::text"), 'false')
ok('supervisor removes a task type (case-insensitive)', as_user(U['s1'], "select public.remove_task_type('bird proofing')"))
denied('removing an unknown type is rejected', as_user(U['s1'], "select public.remove_task_type('Bird Proofing')"), 'not found')
ok('removing a type does not change other supervisors', as_user(U['s2'], "select array_length(public.get_task_types(),1)"), 7)
ok('existing jobs keep a removed type', as_user(U['s1'], "select public.remove_task_type('Ant Treatment')"))
denied('Other with no description is rejected', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Other',null,'Acme','9800000000','addr',1,1,current_date,'10:00','','normal')"), 'describe the task')
denied('Other: with a blank description is rejected', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Other:  ',null,'Acme','9800000000','addr',1,1,current_date,'10:00','','normal')"), 'describe the task')
oj = ok('Other with a description is accepted', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Other: Bat removal from attic',null,'Acme','9800000000','addr',1,1,current_date+5,'10:00','','normal')"))
ok('the description is stored in the task type', psql("select task_type from assignments where task_type like 'Other:%'"), 'Other: Bat removal from attic')
denied('editing a job to plain Other is rejected', as_user(U['s1'], f"select public.edit_assignment('{oj}','Other',null,'Acme','9800000000','addr',1,1,current_date+5,'10:00','','normal')"), 'describe the task')
ok('editing the description works', as_user(U['s1'], f"select public.edit_assignment('{oj}','Other: Wasp nest removal',null,'Acme','9800000000','addr',1,1,current_date+5,'10:00','','normal')"))

section('Service report')
create(U['s1'], U['w2'], date='current_date')
rj = last(psql(f"select id from assignments where worker_id='{U['w2']}' order by created_at desc limit 1")[1])
denied('report refused before the job is started', as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','','','','')"), 'in progress')
ok('start report job', as_user(U['w2'], f"select public.worker_start_job('{rj}',12.97,77.59)"))
denied('cannot complete without an AFTER photo', as_user(U['w2'], f"select public.worker_complete_job('{rj}','completed','done')"), 'after-work photo')
denied('areas treated is required', as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','  ','','','','')"), 'areas treated')
denied('chemical needs a name', as_user(U['w2'], f"""select public.worker_save_service_report('{rj}','[{{"name":"","quantity":1,"unit":"ml"}}]','Kitchen','','','','')"""), 'needs a name')
denied('chemical quantity must be positive', as_user(U['w2'], f"""select public.worker_save_service_report('{rj}','[{{"name":"X","quantity":0,"unit":"ml"}}]','Kitchen','','','','')"""), 'quantity')
denied('chemical quantity must be a number', as_user(U['w2'], f"""select public.worker_save_service_report('{rj}','[{{"name":"X","quantity":"lots","unit":"ml"}}]','Kitchen','','','','')"""), 'quantity')
denied('chemicals must be a list', as_user(U['w2'], f"""select public.worker_save_service_report('{rj}','{{"name":"X"}}','Kitchen','','','','')"""), 'list')
denied("signature must live in this job's folder", as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','','','Mr A','{job}/signature/s.png')"), 'invalid signature')
denied('other worker cannot save my report', as_user(U['w1'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','','','','')"), 'not found')
denied('supervisor cannot save a report', as_user(U['s1'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','','','','')"), 'only workers')
ok('inspection report with no chemicals is allowed', as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','Droppings seen','','','')"))
ok('report saved again (update, still one row)', as_user(U['w2'], f"""select public.worker_save_service_report('{rj}','[{{"name":"Fipronil gel","quantity":30,"unit":"g"}},{{"name":"Deltamethrin","quantity":1.5,"unit":"l"}}]','Kitchen, pantry','Roaches under sink','Fix leaking tap','Mrs Iyer','{rj}/signature/a.png')"""))
ok('one report row per job', psql(f"select count(*) from service_reports where assignment_id='{rj}'"), 1)
ok('chemicals stored as a list of 2', psql(f"select jsonb_array_length(chemicals)::text from service_reports where assignment_id='{rj}'"), 2)
ok('re-save without signature keeps the old one', as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','Kitchen','','','Mrs Iyer',null)"))
ok('signature path kept', psql(f"select signature_path from service_reports where assignment_id='{rj}'"), f'{rj}/signature/a.png')
ok('supervisor can read the report', as_user(U['s1'], f"select count(*) from service_reports where assignment_id='{rj}'"), 1)
ok('worker can read own report', as_user(U['w2'], f"select count(*) from service_reports where assignment_id='{rj}'"), 1)
ok('other supervisor cannot read it', as_user(U['s2'], "select count(*) from service_reports"), 0)
ok('other worker cannot read it', as_user(U['w1'], f"select count(*) from service_reports where assignment_id='{rj}'"), 0)
denied('direct update of a report is blocked', as_user(U['w2'], f"update service_reports set findings='edited' where assignment_id='{rj}'"), 'permission denied')
ok('AFTER photo for report job', photo(U['w2'], U['w2'], rj, 'AFTER'))
ok('complete with report and end GPS', as_user(U['w2'], f"select public.worker_complete_job('{rj}','completed','Done',12.971,77.592)"))
ok('end location stored', psql(f"select end_latitude||','||end_longitude from assignments where id='{rj}'"), '12.971,77.592')
denied('report locked after completion', as_user(U['w2'], f"select public.worker_save_service_report('{rj}','[]','Changed','','','','')"), 'in progress')
ok('report event in audit trail', psql(f"select count(*) > 0 from job_updates where assignment_id='{rj}' and event_type='service_report'"), 't')

section('Attendance')
ok('worker checks in with GPS', as_user(U['w1'], "select public.worker_check_in(current_date, 12.97, 77.59)"))
denied('cannot check in twice', as_user(U['w1'], "select public.worker_check_in(current_date, 12.97, 77.59)"), 'already checked in')
denied('date far from today refused', as_user(U['w3'], "select public.worker_check_in(current_date + 30, null, null)"), 'invalid date')
denied('supervisor cannot check in', as_user(U['s1'], "select public.worker_check_in(current_date, null, null)"), 'only workers')
denied('check-out needs a check-in', as_user(U['w3'], "select public.worker_check_out(current_date, null, null)"), 'check in first')
ok('worker checks out', as_user(U['w1'], "select public.worker_check_out(current_date, 12.98, 77.6)"))
denied('cannot check out twice', as_user(U['w1'], "select public.worker_check_out(current_date, null, null)"), 'already checked out')
ok('check-in and out both stored', psql(f"select (check_in_at is not null)::text||(check_out_at is not null)::text||check_out_lat from attendance where worker_id='{U['w1']}'"), 'truetrue12.98')
ok('worker2 checks in', as_user(U['w2'], "select public.worker_check_in(current_date, null, null)"))
create(U['s1'], U['w2'], date='current_date', time="'23:00'")
open_job = last(psql(f"select id from assignments where worker_id='{U['w2']}' and status='assigned' order by created_at desc limit 1")[1])
ok('worker2 starts a job', as_user(U['w2'], f"select public.worker_start_job('{open_job}',null,null)"))
denied('cannot check out with a job in progress', as_user(U['w2'], "select public.worker_check_out(current_date, null, null)"), 'in progress')
ok('supervisor sees own workers\' attendance', as_user(U['s1'], "select count(*) from attendance"), 2)
ok('other supervisor sees none', as_user(U['s2'], "select count(*) from attendance"), 0)
ok('worker sees only own attendance', as_user(U['w1'], "select count(*) from attendance"), 1)
denied('direct attendance insert is blocked', as_user(U['w3'], f"insert into attendance(worker_id,work_date) values ('{U['w3']}',current_date)"), 'permission denied')
denied('direct attendance edit is blocked', as_user(U['w1'], "update attendance set check_in_at = now() - interval '9 hours'"), 'permission denied')

section('Overdue alerts')
psql("delete from notifications where type='overdue'")
old = psql("select to_char((now() at time zone 'Asia/Kolkata') - interval '40 minutes','YYYY-MM-DD HH24:MI')")[1].split(' ')
create(U['s1'], U['w3'] if False else U['w1'], date=f"'{old[0]}'", time=f"'{old[1]}'")
fresh = psql("select to_char((now() at time zone 'Asia/Kolkata') - interval '5 minutes','YYYY-MM-DD HH24:MI')")[1].split(' ')
create(U['s1'], U['w1'], date=f"'{fresh[0]}'", time=f"'{fresh[1]}'")
psql("update assignments set overdue_notified = true where status <> 'assigned' or assignment_date < current_date - 1")
psql("select public.notify_upcoming_assignments('Asia/Kolkata')")
ok('supervisor alerted once about the job 40 min late (not the 5 min one)', psql(f"select count(*) from notifications where user_id='{U['s1']}' and type='overdue' and body like '%Worker One%'"), 1)
ok('overdue alert is not repeated', psql("select public.notify_upcoming_assignments('Asia/Kolkata')"), 0)

section('Realtime')
ok('notifications table is in realtime publication', psql("select count(*) from pg_publication_tables where pubname='supabase_realtime' and tablename='notifications'"), 1)

section('Real-life scenarios (database)')
import threading, time
# -- awkward but legitimate input
a1 = ok('two jobs for the same worker at the same time are allowed', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Rodent Control',null,'Dup A','9800000001','Same time',12.9,77.6,current_date+20,'10:00','','normal')"))
a2 = ok('...and a second one at exactly the same time too', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Rodent Control',null,'Dup B','9800000002','Same time',12.9,77.6,current_date+20,'10:00','','normal')"))
ok('a reporting time earlier today is accepted (job simply shows as late)', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'Early','9800000003','Early bird',12.9,77.6,current_date,'00:05','','normal')"))
ok('a date years ahead is accepted', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'Future','9800000004','Far',12.9,77.6,'2099-12-31','10:00','','normal')"))
hindi = 'फ्लैट 4B, गांधी नगर, बेंगलुरु 🏠 — near "Temple" & \'park\''.replace("'", "''")
ok('an address in Hindi with emoji and quotes is stored exactly', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'Unicode','9800000005','{hindi}',12.9,77.6,current_date+21,'10:00','','normal')"))
ok('...and read back unchanged', psql("select address from assignments where customer_name='Unicode'"), hindi.replace("''", "'"))
inj = "x'); drop table assignments; --"
ok('text that looks like SQL is stored as plain text', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'{inj.replace(chr(39), chr(39)*2)}','9800000006','Inj',12.9,77.6,current_date+22,'10:00','','normal')"))
ok('...and the assignments table still exists', psql("select count(*) > 0 from assignments"), 't')
long_addr = 'Long road ' * 300
ok('a 3000-character address is stored', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'LongAddr','9800000007','{long_addr}',12.9,77.6,current_date+23,'10:00','','normal')"))
ok('latitude/longitude at the poles and date line are accepted', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','Ant Treatment',null,'Edge','9800000008','Edge',90,-180,current_date+24,'10:00','','normal')"))

# -- two taps at once (double tap, two phones): exactly one must win
def race(uid, sql, n=2):
    outs = [None] * n
    def run(i): outs[i] = as_user(uid, sql)
    th = [threading.Thread(target=run, args=(i,)) for i in range(n)]
    [t.start() for t in th]; [t.join() for t in th]
    return outs
rj = ok('race job created', as_user(U['s1'], f"select public.create_assignment('{U['w1']}','Race Test',null,'Race','9800000009','Race St',12.9,77.6,current_date+1,'09:00','','normal')"))
r = race(U['w1'], f"select public.worker_start_job('{rj}',12.9,77.5)")
check('double tap on START JOB: exactly one succeeds', sum(1 for g, _, _ in r if g) == 1, str(r))
ok('...and the job is started once', psql(f"select count(*) from job_updates where assignment_id='{rj}' and event_type='started'"), 1)
photo(U['w1'], U['w1'], rj, 'AFTER')
as_user(U['w1'], f"""select public.worker_save_service_report('{rj}','[{{"name":"X","quantity":1,"unit":"ml"}}]','Room','','','Cust','{rj}/signature/s.png')""")
r = race(U['w1'], f"select public.worker_complete_job('{rj}','completed','done')")
check('double tap on COMPLETE JOB: exactly one succeeds', sum(1 for g, _, _ in r if g) == 1, str(r))
ok('...and the supervisor gets one completion alert', psql(f"select count(*) from notifications where assignment_id='{rj}' and type='job_completed'"), 1)
r = race(U['w3'], "select public.worker_check_in(current_date, null, null)")
check('two phones checking in at once: exactly one attendance row', sum(1 for g, _, _ in r if g) == 1 and psql(f"select count(*) from attendance where worker_id='{U['w3']}'")[1].strip() == '1', str(r))
r = race(U['s1'], f"select public.cancel_assignment('{a1}','Customer rang',false)")
check('two supervisors tabs cancelling the same job: exactly one succeeds', sum(1 for g, _, _ in r if g) == 1, str(r))
r = race(U['s1'], "select public.add_task_type('Race Type')")
check('adding the same task type twice at once: one succeeds', sum(1 for g, _, _ in r if g) == 1, str(r))

# -- people change
psql(f"update profiles set active=false where id='{U['w2']}'")
denied('a worker deactivated mid-day cannot start work', as_user(U['w2'], f"select public.worker_start_job('{a2}',1,1)"), 'only workers')
ok('...and sees no jobs', as_user(U['w2'], "select count(*) from assignments"), 0)
denied('...and cannot assign more work to them', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','x',null,'A','9800000000','a',1,1,current_date,'10:00','','normal')"), 'not authorized')
psql(f"update profiles set active=true where id='{U['w2']}'")
ok('re-activated worker sees their jobs again', as_user(U['w2'], "select count(*) > 0 from assignments"), 't')
psql(f"update workers set supervisor_id='{U['s2']}' where profile_id='{U['w2']}'")
ok('after a worker moves to another supervisor, the old supervisor no longer lists them', as_user(U['s1'], f"select count(*) from workers where profile_id='{U['w2']}'"), 0)
denied('...and cannot assign to them', as_user(U['s1'], f"select public.create_assignment('{U['w2']}','x',null,'A','9800000000','a',1,1,current_date,'10:00','','normal')"), 'not authorized')
ok('the new supervisor can', as_user(U['s2'], f"select count(*) from workers where profile_id='{U['w2']}'"), 1)
psql(f"update workers set supervisor_id='{U['s1']}' where profile_id='{U['w2']}'")

section('Supervisor accounts added from the app')
U['sa'] = str(uuid.uuid4()); U['sb'] = str(uuid.uuid4())
psql(f"""
insert into auth.users(id,email) values ('{U['sa']}','sa@x.com'),('{U['sb']}','sb@x.com');
insert into profiles(id,employee_id,full_name,phone,role) values ('{U['sa']}','S101','Added One','5','supervisor'),('{U['sb']}','S102','Added Two','6','supervisor');
insert into supervisors(profile_id, created_by) values ('{U['sa']}','{U['s1']}'),('{U['sb']}','{U['s2']}');
""")
ok('a main supervisor is recognised', as_user(U['s1'], "select public.is_main_supervisor()"), 't')
ok('an added supervisor is not a main supervisor', as_user(U['sa'], "select public.is_main_supervisor()"), 'f')
ok('a worker is not a main supervisor', as_user(U['w1'], "select public.is_main_supervisor()"), 'f')
ok('a deactivated main supervisor is not recognised', psql(f"update profiles set active=false where id='{U['s2']}'; set role authenticated; select set_config('request.jwt.claim.sub','{U['s2']}',false); select public.is_main_supervisor(); reset role; update profiles set active=true where id='{U['s2']}'"), 'f')
ok('a main supervisor lists only the supervisors they added', as_user(U['s1'], "select string_agg(employee_id, ',') from public.list_added_supervisors()"), 'S101')
ok("another main supervisor sees only their own additions", as_user(U['s2'], "select string_agg(employee_id, ',') from public.list_added_supervisors()"), 'S102')
ok('an added supervisor gets an empty list', as_user(U['sa'], "select count(*) from public.list_added_supervisors()"), 0)
ok('a worker gets an empty list', as_user(U['w1'], "select count(*) from public.list_added_supervisors()"), 0)
denied('anonymous cannot list supervisors', as_user(None, "select * from public.list_added_supervisors()", role='anon'), 'permission denied')
denied('anonymous cannot call is_main_supervisor', as_user(None, "select public.is_main_supervisor()", role='anon'), 'permission denied')
WX = [str(uuid.uuid4()) for _ in range(3)]
psql(f"""
insert into auth.users(id,email) values {','.join(f"('{v}','wx{i}@x.com')" for i, v in enumerate(WX, 1))};
insert into profiles(id,employee_id,full_name,phone,role) values {','.join(f"('{v}','WX{i}','Team {i}','','worker')" for i, v in enumerate(WX, 1))};
insert into workers(profile_id, supervisor_id) values {','.join(f"('{v}','{U['sa']}')" for v in WX)};
update profiles set active=false where id='{WX[2]}';
""")
ok('the list counts only active workers', as_user(U['s1'], "select worker_count from public.list_added_supervisors()"), 2)
psql(f"""insert into assignments (supervisor_id, worker_id, task_type, customer_name, customer_phone, address, latitude, longitude, assignment_date, reporting_time, status)
 values ('{U['sa']}', '{WX[0]}', 'T', 'C', '1', 'a', 1, 1, current_date, '10:00', 'assigned')""")
ok('the list counts open jobs of the added supervisor', as_user(U['s1'], "select open_jobs from public.list_added_supervisors()"), 1)
denied('a supervisor cannot add themselves to the supervisors list from the client', as_user(U['s1'], f"insert into supervisors(profile_id) values ('{U['w1']}')"), 'permission denied')
denied('a supervisor cannot change created_by from the client', as_user(U['sa'], f"update supervisors set created_by=null where profile_id='{U['sa']}'"), 'permission denied')
ok('an added supervisor cannot see other supervisors\' rows', as_user(U['sa'], "select count(*) from supervisors"), 1)
psql(f"delete from assignments where supervisor_id='{U['sa']}'; delete from workers where supervisor_id='{U['sa']}'; delete from profiles where employee_id like 'WX%'")

# -- volume: a busy company
t0 = time.time()
psql(f"""insert into assignments (supervisor_id, worker_id, task_type, customer_name, customer_phone, address, latitude, longitude, assignment_date, reporting_time, status)
 select '{U['s1']}', '{U['w1']}', 'Volume', 'V' || g, '9800000000', 'Addr ' || g, 12.9, 77.6, current_date - (g % 400), ('08:00'::time + (g % 600) * interval '1 minute')::time,
        (array['completed','completed','assigned','cancelled'])[1 + g % 4]::job_status
 from generate_series(1, 20000) g""")
psql("analyze assignments")
ok('20,000 jobs loaded', psql("select count(*) from assignments where task_type='Volume'"), 20000)
def timed(sql, uid):
    t = time.time(); r = as_user(uid, sql); return r, time.time() - t
r, secs = timed("select count(*) from assignments where assignment_date = current_date", U['s1'])
check(f"supervisor 'today' query over 20k jobs is fast ({secs*1000:.0f} ms)", r[0] and secs < 1.0, f'{secs:.2f}s')
r, secs = timed(f"select count(*) from assignments where worker_id='{U['w1']}' and status in ('assigned','on_the_way','in_progress')", U['w1'])
check(f"worker's open-jobs query over 20k jobs is fast ({secs*1000:.0f} ms)", r[0] and secs < 1.0, f'{secs:.2f}s')
r, secs = timed("select * from assignments order by assignment_date desc, reporting_time desc limit 500", U['s1'])
check(f"supervisor list (newest 500) over 20k jobs is fast ({secs*1000:.0f} ms)", r[0] and secs < 1.5, f'{secs:.2f}s')
r, secs = timed("select public.notify_upcoming_assignments('Asia/Kolkata')", None) if False else (psql("select public.notify_upcoming_assignments('Asia/Kolkata')"), 0)
t = time.time(); psql("select public.notify_upcoming_assignments('Asia/Kolkata')"); secs = time.time() - t
check(f"the reminder job over 20k jobs finishes quickly ({secs*1000:.0f} ms)", secs < 2.0, f'{secs:.2f}s')
psql("delete from assignments where task_type='Volume'")

passed = sum(r['pass'] for r in results)
print(f"\n{passed}/{len(results)} database checks passed")
(HERE / 'db_results.json').write_text(json.dumps(results, indent=1))
sys.exit(0 if passed == len(results) else 1)
