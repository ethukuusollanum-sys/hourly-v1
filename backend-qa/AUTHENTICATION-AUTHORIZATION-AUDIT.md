# Authentication & Authorization Audit — Hourly (2026-12-28)

## Authentication (Supabase Auth)
- Flows present: sign-up + email verification + resend (30s client
  cooldown), sign-in, password reset (redirect to origin), recovery
  set-new-password, sign-out (PII in localStorage cleared, prior pass).
- Fixed: minimum password 6 → 8 in signup + recovery client checks
  (existing passwords unaffected); signup now passes emailRedirectTo
  (was relying solely on dashboard Site URL); name capped 100 chars.
- Owner dashboard steps SQL cannot do (see PRODUCTION-READINESS):
  redirect allowlist must include the production origin; raise
  password policy to ≥8 + leaked-password protection if available;
  review auth rate limits; consider CAPTCHA if abuse appears.
- Session tokens in localStorage: Supabase default; XSS is the risk
  mitigated by React escaping + new CSP. No refresh-token code of our
  own to audit.
- Account enumeration: login errors are generic
  (invalid_credentials); reset/verify responses do not confirm
  account existence beyond Supabase defaults.

## Authorization (RLS + privileges + RPC checks)
Verified by executed tests (local Postgres, fake users A/B/C):
- Outsider cannot read co-member profiles/activities; anon has no
  table privileges at all.
- Co-member cannot read profiles.settings/categories (column
  privilege) or teams.join_code; display profile via RPC only.
- Membership creation only via create/join RPCs; knowing a team id
  grants nothing; team name string grants nothing.
- Owner-only: regenerate code, remove member, see join code.
- Leave via RPC only (owner promotion cannot be bypassed by direct
  DELETE); concurrent leaves serialized by row lock.
- Own-row writes only for activities/profiles; timestamps/ownership
  columns not client-writable; profile email must match auth email.
- Join-code guessing: 10 failures/hour/user throttle + 10-char CSPRNG
  codes (32^10). Code remains a bearer credential — regenerate on leak.

## Residual
- Co-members intentionally see each other's activity names/notes and
  email (Team View feature). Treat team membership as that consent.
- Membership helper functions are an oracle for team-id/user-id
  probing by authenticated users (UUIDs are unguessable; accepted).
- No MFA, no roles beyond owner/member, no per-team permissions.
