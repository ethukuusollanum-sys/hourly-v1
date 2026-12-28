# Backend Architecture Audit — Hourly (2026-12-28)

## Verdict
There is **no custom backend server in production**. The backend is
Supabase (Auth, PostgreSQL, Row Level Security, Storage, Realtime,
SECURITY DEFINER RPCs) + Vercel static hosting + `api/health.js`.
The client talks directly to PostgREST/Realtime with the anon key;
**RLS + column privileges are the authorization layer**. `server/`
(Express/Anthropic) was dead code and is now neutralized (stubbed;
deletion needs a normal git client — the push path cannot delete).

## Components
| Layer | Implementation | Notes |
|---|---|---|
| Auth | Supabase Auth (email/password, reset, resend) | Session in localStorage (Supabase default) |
| DB | Postgres: profiles, activities, teams, team_members, join_attempts | RLS on all; cascades from auth.users |
| API | PostgREST table access + RPCs create_team, join_team_by_code, regenerate_join_code, leave_team, get_my_profile, get_teammate_profiles, get_my_teams | No custom HTTP API |
| Storage | Public bucket `Avatar`, owner-only writes, 2MB PNG limit (§11) | Public URL readable; listing blocked |
| Realtime | postgres_changes on activities (RLS-filtered) | Client debounces refresh (§11 ensures publication) |
| Hosting | Vercel, SPA rewrite, security headers + CSP (this pass) | `api/health.js` liveness only |
| Jobs/email/payments/webhooks | **N/A — none exist** | Supabase sends auth email; no cron, no payments |

## Architecture findings
- Separation is sound for scale: business rules that matter for
  security live in RLS/RPCs/constraints, not only in the client.
- Weaknesses fixed this pass: row-level-only RLS leaked columns
  (settings/categories/join_code) to co-members; direct table writes
  bypassed RPC invariants; whole-JSONB settings writes clobbered
  concurrent edits; dead server was a runnable unauthenticated proxy.
- Remaining structural limits (documented, not fixed): whole-history
  activity load in the client; settings/categories as JSONB (no
  per-key concurrency); no CI; no staging/test Supabase project.
