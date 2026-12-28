# API Audit — Hourly (2026-12-28)

The "API" is PostgREST + RPCs + one Vercel function. Every client call
site was inventoried (`grep supabase.` across client/src).

## RPCs
| RPC | Auth | Validation | Change this pass |
|---|---|---|---|
| create_team(name) | authenticated | 1–60 chars | + max 20 memberships anti-abuse |
| join_team_by_code(code) | authenticated | normalized code | + 10 failed/hour throttle; invalid = 0 rows (so attempt log commits); member response join_code=NULL; + membership cap |
| regenerate_join_code(tid) | owner only | is_team_owner | unchanged (new codes 10-char CSPRNG) |
| leave_team(tid) | member | membership check, owner promotion | + row lock vs concurrent leaves |
| get_my_profile() | self | auth.uid() | **new** — full own row incl. settings/categories |
| get_teammate_profiles(ids) | co-member | shares_team_with, ids capped 500 | **new** — display columns + role only |
| get_my_teams() | member | auth.uid() | **new** — join_code only for owner |

All SECURITY DEFINER functions: `SET search_path=public`, EXECUTE
revoked from PUBLIC, granted to authenticated only. Helpers
(is_team_member/is_team_owner/shares_team_with/my_team_ids) remain
callable by authenticated users — a minor membership oracle, accepted
because RLS policies need them.

## Table access (PostgREST)
- profiles: column privileges (§11). SELECT display columns;
  INSERT/UPDATE own row (RLS + email-match trigger); no DELETE.
- activities: SELECT own+co-member; INSERT/UPDATE own, column-limited
  (no id/created_at/updated_at/user_id writes); DELETE own.
- teams: SELECT (id,name,created_by,created_at) members only; **no
  direct INSERT/UPDATE/DELETE** (was: insert own team with a chosen
  weak join_code; owner update could set join_code to anything).
- team_members: SELECT co-members; DELETE owner-removes-member only
  (was: self-delete bypassed leave_team owner promotion); no
  INSERT/UPDATE (membership only via RPC).
- join_attempts: no grants, no policies — RPC-internal only.
- anon role: all table privileges revoked; own-row policies are now
  explicitly TO authenticated (were PUBLIC).

## Client call-site fixes
- Writes verify affected rows (`.select('id')`): RLS-blocked update/
  delete previously reported fake success (0 rows, no error).
- ActivityModal double-submit: synchronous ref guard (state guard
  raced on double-click); field-length validation before write.
- No client-supplied created_at/updated_at (forgeable; DB owns them).
- Raw Postgres errors no longer shown to users (friendlyDbError).
- Activities load: explicit column list (was select *), realtime
  refresh debounced 600ms (was full-history reload per row event).
- updateProfile: settings diff-merge onto freshest row + optimistic
  updated_at check (was whole-JSONB clobber from stale screens).

## api/health.js
GET/HEAD only (405 + Allow otherwise), Cache-Control: no-store.
Deliberately does not ping Supabase (quota + misleading signal).
Verify on preview that /api/health is not swallowed by the SPA rewrite.
