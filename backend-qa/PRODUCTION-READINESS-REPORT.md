# Production Readiness Report — Hourly Backend (2026-12-28)

## Verdict
Backend is production-appropriate for its scale **after** this pass
is merged, deployed, and §11 SQL is run by the owner. Until the SQL
runs, B-01/B-02/B-03/B-05/B-06 remain open in the live database
(client fixes alone don't close them).

## Owner checklist (in order)
1. Review PR; on the **preview**: login, check browser console for
   CSP violations, avatar upload, realtime team update, /api/health
   returns JSON (not index.html).
2. Merge (client deploys first — dual-mode, safe before SQL).
3. Supabase SQL Editor: re-run whole `supabase/schema.sql`.
   Note: it de-duplicates duplicate break rows (keeps newest).
4. Verify: settings save, log create/edit/delete, holiday/report,
   Team View with second account (member must NOT see join code;
   owner must), join with a new 10-char code, leave team,
   wrong-code join shows "Invalid join code".
5. Supabase dashboard (SQL cannot do these):
   - Auth → URL Configuration: Site URL + Redirect URLs include
     https://hourly-tracker-v1.vercel.app (password reset/verify).
   - Auth → password policy: minimum 8; enable leaked-password
     protection if available on your plan.
   - Auth → rate limits: review sign-in/sign-up/reset limits.
   - Storage: confirm Avatar bucket shows 2MB / image/png limits.
   - Database → backups: confirm PITR/daily backup status on plan.
6. Delete `server/` folder with a normal git client (stubbed here
   because deletions can't be pushed through the connector).
   Also still open from earlier passes: resized PWA icon upload,
   old vikiviki13/Hourly-Tracker-v1 repo archive/private decision.

## Remaining risks / next passes
- Whole-history activity load (perf ceiling) — date-windowed queries.
- Dependency upgrades (React/Vite/router majors) + npm audit in CI.
- CI: run tests/lint/build on PRs (none exists).
- Staging Supabase project + authenticated E2E (no test account).
- style-src unsafe-inline until inline styles are extracted.
- Join code is a bearer credential; co-members see notes/emails
  by design. No MFA.
