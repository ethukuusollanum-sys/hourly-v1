# Team membership migration — owner runbook

Replaces guessable free-text `settings.team` matching with real team
membership (`teams` + `team_members`, join codes, owner/member roles).
After this migration, typing someone's team name grants **nothing**;
access comes only from membership rows, enforced by RLS.

## Rollout order (important)

1. **Deploy the dual-mode client first** (merge the PR; Vercel deploys
   `main`). Before the SQL runs, the client detects that the `teams`
   tables don't exist and behaves exactly as before (legacy string
   matching). Settings → Team shows the old name field with a note.
2. **Run the SQL**: Supabase dashboard → SQL Editor → paste the whole
   `supabase/schema.sql` → Run. It is idempotent (safe to re-run):
   - creates `teams` / `team_members`, helpers, RPCs, RLS policies;
   - backfills one team per distinct non-empty `settings.team` string
     (including personal `team-xxxxxx` names), earliest profile =
     owner — **only while no teams exist yet**, so re-running never
     duplicates;
   - replaces the string-match SELECT policies on `profiles` and
     `activities` with co-membership checks and drops `current_team()`.
3. **Reload the app** (open tabs pick it up within ~30s, or on reload).
   Settings → Team now shows your team, its join code, and
   create/join/leave controls.

Do **not** run the SQL before deploying the client: the old client only
knows string matching, so Team View would go empty for everyone until
the new client ships. (Logs themselves are never at risk either way.)

## Verification queries (SQL Editor)

```sql
-- Teams and member counts created by the backfill
SELECT t.name, t.join_code, count(m.user_id) AS members,
       count(*) FILTER (WHERE m.role = 'owner') AS owners
FROM teams t LEFT JOIN team_members m ON m.team_id = t.id
GROUP BY t.id, t.name, t.join_code
ORDER BY t.name;

-- Every profile with a team string should now be a member
SELECT count(*) AS profiles_with_team_string
FROM profiles
WHERE nullif(btrim(settings->>'team'), '') IS NOT NULL;

SELECT count(DISTINCT user_id) AS members FROM team_members;

-- String-match access is gone: no policy should mention settings team
SELECT policyname, qual FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('profiles', 'activities');
```

## Two-account acceptance test (do this before announcing)

Use two real/test accounts A and B in separate browsers:

1. A: Settings → Team — confirm the backfilled team + join code show.
2. B: Settings → Team → Join with A's code → A appears in B's Team
   View and vice versa; today's logs are visible both ways.
3. B: create a different team (switch) → A disappears from B's Team
   View immediately after reload.
4. **String grants nothing**: B sets their profile `settings.team` to
   A's exact team name (old client, or SQL:
   `UPDATE profiles SET settings = settings || '{"team":"<A team name>"}' WHERE id = '<B id>';`)
   → B still cannot see A. This is the core security property.
5. A (owner): Regenerate join code → old code now fails with
   "join code is not valid", new code works.
6. Owner leaves a team with members → earliest member becomes owner;
   last member leaves → team is deleted.
7. New signup → onboarding → a private team exists in Settings → Team
   with its own join code.

## Notes / residual risks

- **Join code = bearer credential.** Anyone with the 8-character code
  can join and read members' logs. Share it like a password; owners
  can regenerate it. Codes use an unambiguous 32-char alphabet
  (32^8 ≈ 1.1e12 combinations) and teams cannot be enumerated —
  `join_team_by_code` only reveals the team whose code was presented.
  There is no rate limiting on code guessing in Postgres; Supabase
  Auth/API rate limits are the only throttle. Consider adding
  per-user attempt logging if this becomes a public multi-tenant app.
- **Profile column exposure:** RLS is row-level, so co-members can
  read every column of each other's profile rows (email, full
  settings JSON) via the API, even though the client selects only
  id/name/email/photo/role. Treat profile fields as team-visible.
  A column-restricted view would fix this properly (future work).
- One team at a time in the UI (create/join switches you out of other
  teams). The schema supports multiple memberships; backfilled users
  have exactly one.
- `settings.team` remains as a display name only.

## Rollback

If something goes wrong after running the SQL, restore string matching
by re-running the previous `schema.sql` policy sections (git history:
the version before this migration) — specifically recreate
`public.current_team()` and the two "teammate" SELECT policies, and
drop the membership policies. The dual-mode client will keep using
membership mode while the tables exist, so also
`DROP TABLE team_members; DROP TABLE teams;` to return clients to
legacy mode. No activity/profile data is touched by rollback.
