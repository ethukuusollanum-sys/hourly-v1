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

## Blocked P1 — team access model (do not half-implement)
Current: `settings.team` free text; RLS SELECT on profiles+activities for
anyone whose team string matches. Guessing/typing a team name (e.g. a company
name) grants read of teammates' emails, settings and full history. No invite,
approval, or revocation.
**Migration plan** (needs owner + product decisions):
1. Tables: `teams(id, name, created_by)`, `team_members(team_id, user_id,
   role, status invited/active, invited_by, created_at)`, PK (team_id,user_id).
2. Backfill: one team per distinct non-empty `settings.team`; members = users
   with that string, status active (owner confirms list before enforcing).
3. RLS: replace string-match policies with membership checks via
   `is_team_member(team_id)` SECURITY DEFINER; profiles readable only by
   self + active co-members; activities likewise. Keep own-row policies.
4. Client: team create/invite/accept/leave UI; Settings team field becomes
   membership management; onboarding creates private team row.
5. Rollout: ship schema + dual-read, backfill, verify counts, then enforce
   new policies and drop string matching. Test with two test accounts first.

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
