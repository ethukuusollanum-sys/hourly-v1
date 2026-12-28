# Backend Test Report — Hourly (2026-12-28)

## Unit tests (client, node:test)
- Baseline: 50 pass. After: **56 pass, 0 fail** (6 new in
  tests/backend.test.js: settingsPatch/applySettingsPatch clobber
  guard, validateActivityFields limits, friendlyDbError no-leak,
  isMissingRpcError, join zero-row handling; team.test.js updated
  for 10-char codes + legacy 8-char validity).
- Lint: 0 errors, 156 warnings (pre-existing baseline, unchanged).
- Build: passes (exceljs chunk-size warning pre-existing).
- CSP inline-script hash verified identical in client/index.html
  and built dist/index.html.

## Database execution (local PostgreSQL via pgserver + psycopg)
Supabase stubs: auth.users, auth.uid() via GUC, anon/authenticated/
service_role roles, storage.buckets/objects, supabase_realtime
publication. Results:
- schema.sql executed clean; **second run clean (idempotent)**;
  184 statements parse-checked with pglast as well.
- 20 assertions passed: auto-profile trigger; create_team 10-char
  code; join by code (member join_code NULL); co-member settings
  column blocked (42501); teammate RPC incl. role; teams.join_code
  column blocked; get_my_teams owner-only code; outsider isolation;
  join throttle after 10 failures; created_at forgery blocked; slot
  constraint; unique break index; co-member activity visibility;
  email spoof blocked; direct teams INSERT blocked; direct
  self-leave blocked; leave owner promotion; anon blocked; all 18
  check constraints validated; realtime publication contains
  activities.

## Not tested / honest gaps
- Production Supabase: NOT touched. Real PostgREST schema-cache,
  storage API, realtime delivery, and auth email flows need owner
  verification after deploy + SQL run (checklist in
  PRODUCTION-READINESS-REPORT.md).
- npm audit: endpoint returned an error again (registry policy);
  CVE status unknown. npm outdated shows 2024-era majors available
  (React 19, Vite 8, router 7) — upgrade is a separate pass.
- No browser/CSP runtime test available here; CSP must be checked
  on the Vercel preview (console) before merge.
- No load/performance benchmarks run; none claimed.
