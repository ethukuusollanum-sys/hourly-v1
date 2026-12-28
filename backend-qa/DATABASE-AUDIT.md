# Database Audit — Hourly (2026-12-28)

Schema executed for real against a local PostgreSQL (pgserver) with
Supabase stubs (auth.users/auth.uid, storage, roles, realtime
publication), twice (idempotency), plus 20 RLS/RPC assertions — all
passed. It has **not** been executed against the production Supabase
project; owner re-runs schema.sql after client deploy.

## Tables
- profiles(id→auth.users CASCADE, name, email, photo_url, settings
  JSONB, categories JSONB, created_at, +updated_at §11)
- activities(id, user_id→auth.users CASCADE, name, category, duration,
  notes, date, slot, is_break, work_start, created_at, updated_at)
- teams(id, name, join_code UNIQUE, created_by SET NULL, created_at)
- team_members(team_id CASCADE, user_id CASCADE, role check, PK pair)
- join_attempts (§11, throttle log, cascade delete)

## Fixed this pass (§11 + RPC edits)
1. Join codes: `random()` (predictable) 8 chars → CSPRNG
   (gen_random_uuid bytes) 10 chars; legacy 8-char codes still valid.
2. Column privileges close co-member over-read of
   profiles.settings/categories and teams.join_code.
3. Constraints added + guarded VALIDATE: category/notes/name/email/
   photo_url lengths+shape, slot format+ordering, date range,
   settings ≤64KB, categories ≤32KB/≤100, team name ≤60, join_code
   format. Pre-existing NOT VALID constraints also validated.
4. NOT NULL backfilled+enforced (name/photo/settings/categories/
   duration/notes/is_break); updated_at trigger-maintained.
5. Duplicate scheduled breaks de-duplicated (newest kept) + partial
   unique index (user_id,date,slot) WHERE is_break — break-sync is
   now idempotent across tabs/devices; client tolerates 23505.
6. Redundant indexes dropped (activities user_id-only, date-only,
   team_members team_id-only — all prefixes/unused). Kept:
   activities(user_id,date) matching the main query,
   team_members(user_id) for membership checks.
7. handle_new_user: ON CONFLICT DO NOTHING (profile pre-existing no
   longer fails signup), name truncated to 100, email to 254.
8. Profile email spoofing blocked by trigger (must equal auth email).
9. Avatar bucket: 2MB + image/png only; anonymous object listing
   removed (public file URLs unaffected).
10. Realtime publication ensured for activities (idempotent DO block).

## Query patterns vs indexes
- Activities load: `user_id IN (teammates) ORDER BY created_at,id`
  paginated 1000 — uses (user_id,date) partially; ordering by
  created_at may sort. Acceptable at current scale; whole-history
  load is the bigger cost (see PERFORMANCE-AUDIT).
- Membership checks: team_members(user_id) + PK (team_id,user_id). OK.
- No N+1 found: TeamView one profiles query; fetchMyTeams now one RPC.

## Remaining
- settings/categories JSONB: no per-key constraints beyond size/shape.
- activities has no FK to categories (by design; deleted categories
  display via name fallback).
- No soft-delete/audit history; deletes are hard deletes (own rows).
