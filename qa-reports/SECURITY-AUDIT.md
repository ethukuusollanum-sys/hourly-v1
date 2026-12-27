# Security Audit

## Fixed in this pass
- **Env example leaked the pattern for secrets in the client bundle**:
  root `.env.example` listed `SUPABASE_SERVICE_ROLE_KEY` + `ANTHROPIC_API_KEY`
  and README told users to copy it into `client/.env` (VITE_ vars are public).
  Now client-only anon key + explicit warning.
- **Shared-team default**: blank team in Settings assigned `"My Team"`,
  silently sharing logs with strangers. Fixed (BUG-02).
- **Account PII persistence**: names/emails/photos in `localStorage`
  (`ht_accounts`) survived logout. Cleared on SIGNED_OUT.
- **Security headers** added in `vercel.json`: `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`.
- **TeamView over-fetch**: `select('*')` on teammate profiles pulled full
  settings JSONB to the client. Now selects id/name/email/photo/role only.
  (RLS still permits the wider read — see blocked item.)
- **Schema hardening** (`supabase/schema.sql`, owner must run it):
  non-recursive `current_team()` SECURITY DEFINER helper with
  `SET search_path`, empty team never matches, UPDATE policies gained
  `WITH CHECK`, trigger `SET search_path`, NOT VALID constraints
  (duration/name/work_start/settings/categories shapes), `Avatar` bucket +
  owner-only write policies.
- **XSS**: no `dangerouslySetInnerHTML`/`innerHTML`/`eval` in client;
  React text escaping relied on (removed double-escaping `esc()`).
  Excel export writes strings via ExcelJS (not formulas).

## Team access model — migration implemented (rollout pending)
Was: `settings.team` free text; RLS SELECT on profiles+activities for
anyone whose team string matches — guessing a team name granted read of
teammates' emails, settings and full history, with no invite/revocation.

Now implemented (dual-mode client + `supabase/schema.sql` +
`supabase/TEAM-MIGRATION.md` runbook):
- `teams(id, name, join_code unique, created_by)` +
  `team_members(team_id, user_id, role owner/member)`, PK (team_id,user_id).
- RLS: teams visible to members only; **no INSERT policy on
  team_members** — membership is created only via SECURITY DEFINER RPCs
  `create_team` / `join_team_by_code` (teams cannot be enumerated;
  knowing a team id is not enough to join), `regenerate_join_code`
  (owner-only), `leave_team` (promotes earliest member / deletes empty
  team). Helpers `is_team_member` / `is_team_owner` /
  `shares_team_with` are SECURITY DEFINER with `SET search_path`.
- Profiles/activities teammate SELECT now requires co-membership;
  `current_team()` and string matching are dropped. Backfill: one team
  per distinct non-empty `settings.team` (incl. personal `team-xxxxxx`),
  earliest profile = owner, runs only while no teams exist (idempotent).
- Client (`client/src/lib/team.js`): detects membership mode by probing
  `team_members` (missing-table errors => legacy string mode, behaviour
  unchanged; transient errors fail closed to solo and are not cached).
  Settings → Team manages create/join-by-code/copy/regenerate/leave
  (one team at a time in UI); onboarding auto-creates a private team in
  membership mode. `settings.team` kept as display name only.
- **Rollout order**: deploy client FIRST, then run `schema.sql`, then
  two-account verification (create/join/leave; changing `settings.team`
  grants nothing). See `supabase/TEAM-MIGRATION.md`. SQL was syntax- and
  plpgsql-parse-checked locally (pglast); it has NOT been executed
  against a live Supabase project — owner verification is required.
- Residual: join code is a bearer credential (32^8 space, no in-DB rate
  limiting on guesses); profile rows are fully readable by co-members
  (RLS is row-level — email/settings columns included) though the
  client selects minimal columns. A column-restricted view is future
  work. Also update the schema-hardening bullet above: `current_team()`
  is superseded by the membership helpers.

## Not added: CSP
A correct CSP must allow: inline boot-watchdog script + inline styles
(`'unsafe-inline'` or hashes), Google Fonts (fonts.googleapis.com /
fonts.gstatic.com), Supabase REST/Realtime (`https://*.supabase.co`,
`wss://*.supabase.co`), avatar images (Supabase storage + data/blob),
service worker. Without a browser to verify, shipping CSP risks breaking
auth/fonts. Proposed starting point for a preview-tested follow-up:
`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'
'unsafe-inline' https://fonts.googleapis.com; font-src
https://fonts.gstatic.com; img-src 'self' data: blob: https:;
connect-src 'self' https://*.supabase.co wss://*.supabase.co;
worker-src 'self'; frame-ancestors 'none'; base-uri 'self'`.

## Other notes
- Anon key in bundle is expected; RLS is the control. Service-role key must
  never ship to client (now documented).
- Dependency CVEs: unknown — `npm audit` blocked by registry policy here.
- Auth: password min 6 (Supabase default), reset/verify flows present;
  rate limiting is Supabase-side. Session in localStorage is Supabase default.
