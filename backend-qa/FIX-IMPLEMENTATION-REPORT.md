# Fix Implementation Report — Backend Audit (2026-12-28)

Branch: backend-audit-fixes (from main f2af993). No push/PR/merge by
the audit agent; parent/owner handle that. Push constraint: deletions
cannot be pushed, so dead code is stubbed, not deleted.

## Schema (supabase/schema.sql)
- gen_join_code: 10-char CSPRNG (gen_random_uuid bytes), legacy
  8-char codes remain valid.
- create_team/join_team_by_code: 20-membership cap; join throttle
  (join_attempts, 10 fails/hour, zero-row invalid), member response
  join_code=NULL; leave_team row lock.
- handle_new_user: ON CONFLICT DO NOTHING + truncation.
- New §11: updated_at triggers; NOT NULL backfill; 11 new constraints
  + guarded VALIDATE of all; break dedupe + unique index; redundant
  index drops; join_attempts table; get_my_profile /
  get_teammate_profiles / get_my_teams RPCs; column privileges for
  profiles/activities/teams/team_members; anon revocation; teams
  direct-write policies dropped; team_members delete = owner-remove;
  profile-email trigger; avatar bucket limits + listing removal;
  realtime publication guard. Idempotent; executed twice locally.

## Client
- lib/team.js: 10-char codes (8 legacy valid), format XXXXX-XXXX,
  RPC-first fetchMyTeams, fetchTeammateProfiles, join zero-row error,
  isMissingRpcError.
- App.jsx: RPC-first profile load; updateProfile settings diff-merge
  + optimistic updated_at + row verification; recovery password ≥8.
- helpers.js: LIMITS, validateActivityFields, settingsPatch,
  applySettingsPatch, friendlyDbError (+ tests).
- ActivityModal: ref double-submit guard, validation, no client
  timestamps, user-scoped verified update/delete, friendly errors.
- Dashboard/DailyLogs: verified user-scoped delete.
- useBreakSync: no client timestamp, 23505 per-row tolerant retry.
- ActivitiesContext: realtime debounce, explicit columns.
- AuthPage: password ≥8, emailRedirectTo, name cap.
- TeamView: fetchTeammateProfiles. TeamSettings: join code hidden
  for non-owners, 10-char placeholder. CropModal: 2MB pre-check.

## Platform / dead code
- api/health.js: GET/HEAD only, no-store.
- vercel.json: CSP (watchdog sha256 verified in dist) + HSTS.
- server/: index/routes stubbed (exit 1), deps removed, .env.example
  scrubbed, README added; root package.json scripts client-only;
  lockfiles regenerated empty of legacy deps.
- README: 10-char codes, §11 rollout, server status.

## Sequencing (important)
1. Merge/deploy client first — dual-mode, works before SQL.
2. Owner re-runs supabase/schema.sql in Supabase SQL Editor.
3. Owner verification: login, profile/settings save, log create/edit/
   delete, break row, Team View, create/join/leave team with second
   account, avatar upload, /api/health, CSP console errors.
