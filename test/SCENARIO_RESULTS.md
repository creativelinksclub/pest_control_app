# Real-life scenario results

Legend: ✅ tested and passing · ◐ tested in part · ⚠ cannot be tested without real devices / a real Supabase project (do these by hand)

Suites: browser flow `test/ui/e2e.cjs` (116), real-life scenarios `test/ui/scenarios.cjs` (16), real Postgres `test/db/run_db_tests.py` (275, includes concurrency and 20,000-job volume), function/link unit tests `test/fn` (18 + 18), sideways-scroll audit `test/ui/overflow-audit.cjs`, print check `test/ui/print-check.cjs`.

| # | Scenario | Result | How |
|---|----------|--------|-----|
| 1 | Wrong password | ✅ | e2e |
| 2 | Employee ID in lower case | ✅ | scenarios |
| 3 | Worker uses the Supervisor card | ✅ | e2e |
| 4 | Supervisor uses the Worker card | ✅ | e2e |
| 5 | Deactivated worker (signed in / signing in) | ✅ | scenarios + DB |
| 6 | Forgot password | ◐ | request flow tested; the admin reset script needs a real project |
| 7 | Change own password | ✅ | e2e |
| 8 | Reopen the site later, still signed in | ⚠ | real Supabase session storage |
| 9 | Same worker on two phones | ◐ | actions are safe (DB race tests); real sessions ⚠ |
| 10 | Wrong phone clock | ◐ | server stamps all times (forging refused); countdown text uses the phone clock |
| 11 | Add worker, valid | ✅ | e2e + function tests |
| 12 | Duplicate ID, any letter case | ✅ | e2e + function tests |
| 13 | ID with spaces/symbols | ✅ | e2e + function tests |
| 14 | Copy login details button | ⚠ | needs real clipboard permission |
| 15 | Worker sees no Add Worker | ✅ | e2e |
| 16 | Re-using a deactivated person's ID | ✅ | function tests |
| 17 | Empty assign form | ✅ | e2e |
| 18 | Customer name / phone missing or too short | ✅ | e2e + DB |
| 19 | Location by map tap / link | ✅ | e2e; address search ⚠ (needs internet) |
| 20 | Location link formats | ✅ | link tests (18) + e2e |
| 21 | Dragging the pin | ⚠ | real map |
| 22 | Hindi / emoji / quotes / very long address | ✅ | scenarios + DB |
| 23 | Add/remove task types, Other | ✅ | e2e + DB |
| 24 | Other needs a description | ✅ | e2e + DB |
| 25 | Urgent tag | ✅ | scenarios |
| 26 | Reporting time already past | ✅ | scenarios + DB |
| 27 | Date years ahead | ✅ | scenarios + DB |
| 28 | Recurring (weekly, monthly on the 31st, 1 and 13 visits) | ✅ | e2e + DB |
| 29 | Two jobs, same worker, same time | ✅ | scenarios + DB |
| 30 | Edit before start | ✅ | e2e + DB |
| 31 | Edit after start refused | ✅ | DB |
| 32 | Cancel one / cancel later visits | ✅ | e2e + DB |
| 33 | Worker with no jobs | ✅ | e2e |
| 34 | Start button only for today's jobs | ✅ | scenarios |
| 35 | I'm On the Way | ✅ | scenarios + DB |
| 36 | Poor signal | ⚠ | real network |
| 37 | View Location / Directions | ✅ | e2e (real map ⚠) |
| 38 | Tap-to-call | ✅ | e2e |
| 39 | Up next with countdown | ✅ | e2e |
| 40 | START JOB locked without photo | ✅ | e2e + DB |
| 41 | Camera, gallery, several, large photos | ✅ | e2e (compression); real camera ⚠ |
| 42 | Non-image files | ✅ | scenarios (found a silent failure; now tells the worker) |
| 43 | Upload fails, retry | ✅ | e2e |
| 44 | Remove / retake before sending | ✅ | e2e |
| 45 | Camera permission denied | ⚠ | real device |
| 46 | GPS denied | ◐ | job starts without GPS in the harness; real GPS ⚠ |
| 47 | App closed mid-upload | ⚠ | real device |
| 48 | Complete without after photo | ✅ | e2e + DB |
| 49 | Complete without service report | ✅ | e2e + DB |
| 50 | Service report and signature | ✅ | e2e (drawn on a simulated touch screen) |
| 51 | Supervisor sees Awaiting review | ✅ | e2e |
| 52 | Double tap START / COMPLETE, two phones | ✅ | scenarios + DB race tests |
| 53 | Report a problem | ✅ | e2e + DB |
| 54 | Cancelled while the worker has it open | ✅ | scenarios |
| 55 | Request more photos | ✅ | e2e + DB |
| 56 | Dashboard counts | ✅ | e2e |
| 57 | Overdue after 15 min + alert | ✅ | DB + e2e |
| 58 | Filter chips and detail panel | ✅ | e2e |
| 59 | Review photos, report, signature | ✅ | e2e |
| 60 | Approve / more photos / flag | ✅ | e2e + DB |
| 61 | Print / PDF of the report | ✅ | print check (menus hidden, report in PDF); phone print dialog ⚠ |
| 62 | Calendar | ✅ | e2e |
| 63 | Customers page | ✅ | e2e |
| 64 | Attendance | ✅ | e2e + DB |
| 65 | Notifications | ✅ | e2e + DB |
| 66 | Mark read / open job | ✅ | e2e |
| 67 | Live notifications | ◐ | harness; real Supabase realtime ⚠ |
| 68 | Alerts with the app closed | — | not a feature: no push notifications |
| 69 | Another worker's job link | ✅ | e2e + DB |
| 70 | Another supervisor's job/worker/customer | ✅ | e2e + DB |
| 71 | Worker opening supervisor pages | ✅ | e2e |
| 72 | Photo links | ✅ | DB (private bucket, per-job access); real signed links ⚠ |
| 73 | Back button after sign-out | ✅ | scenarios |
| 74 | Worker moved to another supervisor | ✅ | DB |
| 75 | Phones, tablet, laptop widths (320–1280 px) | ✅ | audit; real devices ⚠ |
| 76 | Landscape | ✅ | audit (844 and 667 px wide) |
| 77 | Large text | ✅ | audit at 150%; dark mode: the app has none |
| 78 | Slow / no connection | ⚠ | real network |
| 79 | Very old phone or browser | ⚠ | real devices |
| 80 | Many jobs | ✅ | DB (20,000 jobs, queries under 0.2 s) + 400 jobs in the screens |
| 81 | Real Supabase project | ⚠ | by hand |
| 82 | Add Worker function deployed | ⚠ | by hand |
| 83 | Real maps | ⚠ | by hand |
| 84 | Real camera and GPS | ⚠ | by hand |
| 85 | Print from a phone | ⚠ | by hand |
| 86 | Scheduled reminders (pg_cron) | ◐ | the reminder logic is tested; the schedule needs pg_cron enabled |
