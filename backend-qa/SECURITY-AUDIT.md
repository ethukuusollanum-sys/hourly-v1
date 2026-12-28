# Security Audit — Hourly (2026-12-28)

## Critical/High fixed
1. **Dead server was a live-fire weapon**: `server/` Express app had
   unauthenticated `POST /ai/summary` with `cors()` open, spending the
   owner's Anthropic key, leaking error detail. Not deployed, but one
   `npm start`/deploy away from abuse. Neutralized to a stub that
   exits; deps removed; root scripts no longer reference it.
   Owner should delete `server/` with a normal git client.
2. **Co-member column over-read**: RLS is row-level, so any teammate
   could read full profiles rows (settings incl. day overrides,
   categories) and teams.join_code via the API, then invite anyone.
   Fixed with column privileges + owner/self-scoped RPCs (§11).
3. **Join-code brute force**: 8 chars from predictable `random()`,
   unlimited guesses. Now 10 chars CSPRNG + 10 failures/hour throttle.
4. **Direct-write bypasses**: teams INSERT (choose your own weak
   join_code), owner UPDATE (set join_code arbitrarily), team_members
   self-DELETE (skip owner promotion). All revoked/policy-tightened.

## Medium fixed
- Client-forgeable created_at/updated_at/user_id on activities
  (column grants + removed client timestamps).
- Profile email spoofing (trigger vs auth.users).
- Unbounded JSONB/text (settings/categories/name/notes/photo_url
  size+shape constraints; avatar bucket 2MB PNG-only; anonymous
  storage listing removed).
- Raw DB errors shown to users (schema/constraint leakage) →
  friendlyDbError mapping.
- CSP added (script-src self + sha256 of the inline boot watchdog,
  verified against built dist/index.html; style unsafe-inline still
  required by React inline styles; connect/img limited to
  *.supabase.co + fonts). HSTS added. **Preview-test before merge**:
  auth, realtime, avatar upload, fonts, PWA install.
- Password minimum 6 → 8 (client; dashboard policy is owner step).

## Checked, OK
- No service_role/Anthropic secret values in repo (grep; only
  placeholder text in .env.example files, now scrubbed in server/).
  Anon key in bundle is by design; RLS is the control.
- No dangerouslySetInnerHTML/innerHTML/eval in client.
- SQL injection: all access via PostgREST parameterization + plpgsql
  with bound parameters; the one dynamic SQL (constraint validation)
  uses format(%I) on catalog names only.
- SECURITY DEFINER functions all pin search_path; EXECUTE revoked
  from PUBLIC.

## Residual / accepted
- Join code = bearer credential (regenerate on leak).
- Co-members see activities incl. notes + emails (product feature).
- style-src 'unsafe-inline' (inline styles everywhere; ~485 sites).
- npm audit endpoint errored again in this environment — dependency
  CVE status unknown, not claimed clean. Deps are 2024-era ranges
  (lockfile resolves newer patches); upgrade pass recommended.
- No CAPTCHA/rate-limit beyond Supabase Auth defaults + join throttle.
