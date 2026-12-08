# Tests

## Database (141 checks)
Needs a local PostgreSQL 16 and `psql`. `test/db/supabase_stub.sql` stands in for Supabase auth/storage; `schema.sql` is then applied unchanged.
`PGHOST=<socket dir> PGPORT=<port> PGUSER=<user> python3 test/db/run_db_tests.py`

## Browser (89 checks)
Runs the real `src/` code with a simulated in-memory backend (`test/ui/shims`). Needs esbuild, tailwindcss and playwright with Chromium; point `TOOLS` at the node_modules folder that holds them.
`node test/ui/build.mjs && node test/ui/shell.mjs`, serve `dist-preview/`, then `node test/ui/e2e.cjs`.

These do not cover hosted Supabase, the real map tiles, or a phone camera: do a first run with your own project (see the main README).

## Add-worker function

`node test/fn/manage_worker.test.mjs` and `node test/fn/manage_supervisor.test.mjs` do the same for the other two Edge Functions. `node test/fn/create_worker.test.mjs` unit-tests the Edge Function's logic (`supabase/functions/create-worker/core.ts`) against an in-memory fake: role checks, validation, duplicate IDs, rollback. The deployed function itself, and its use of the real service-role key, can only be tested against a real Supabase project.
