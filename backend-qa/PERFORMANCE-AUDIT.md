# Performance Audit — Hourly (2026-12-28)

No fabricated measurements: timings below are code-level facts, not
benchmarks. Authenticated load testing was not possible (no test
account; production data untouched).

## Fixed
- Realtime: every activities row event previously triggered a
  full-history reload (paginated, all teammates). Now debounced
  600ms and coalesced; explicit column list instead of select *.
- fetchMyTeams: two queries → one RPC (fallback retained).
- Redundant indexes dropped (write overhead): activities(user_id),
  activities(date), team_members(team_id).
- updateProfile settings save: one extra profile fetch (merge guard)
  — deliberate correctness trade, small row.

## Known bottlenecks (documented, not fixed this pass)
1. **Whole-history load**: ActivitiesContext loads every activity for
   self+teammates on login and on (debounced) realtime events.
   Fine at hundreds/thousands of rows; will degrade linearly.
   Fix direction: date-windowed queries per screen + export fetch
   on demand. Needs product-level change; not done silently.
2. Activities ORDER BY created_at vs (user_id,date) index: possible
   sort step. Add (user_id, created_at) only if EXPLAIN on real data
   shows it matters.
3. Bundle: exceljs chunk >500kB (lazy-loaded, prior pass). Main chunk
   warning remains.
4. No caching layer beyond service worker precache + PostgREST.

## DB
- Membership helpers are STABLE SECURITY DEFINER with indexed lookups.
- join_attempts indexed (user_id, attempted_at DESC), pruned per user
  on join attempts (rows older than 1 day deleted for that user).
