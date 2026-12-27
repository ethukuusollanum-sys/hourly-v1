# Final QA Report — hourly-v1

## Scope executed
Full static audit (pages, components, hooks, contexts, helpers, schema,
config, SW/manifest/CSS), logic reproduction in Node, 28 new zero-dependency
unit tests, production build + lint + local preview smoke. Two independent
read-only audit passes cross-checked findings.

## Numbers
- Modules analysed: 7 pages, 16 components, 3 hooks, 3 contexts, helpers,
  local summary, schema, vercel/SW/manifest/CSS.
- Test cases: 28 automated executed (**28 pass, 0 fail**), 8 blocked (listed).
- Bugs: **41 fixed** (P1: config crash, profile race, TimePicker, team default, onboarding, overlapping breaks, 1000-row truncation; rest P2/P3),
  **8 documented not fixed** with blockers (team-access model P1 is the big one).
- Build: pass. Lint: 0 errors. Bundle main 541.47 kB (gzip 153.52).
- npm audit: blocked by registry policy — vulnerability status unknown.

## Critical unresolved
1. **Team access by guessable string (P1, blocked)** — migration plan in
   SECURITY-AUDIT; needs product decisions + owner-run SQL + test accounts.
2. **Live DB state unverified** — owner must run updated `supabase/schema.sql`
   (incl. `work_start`, Avatar bucket/policies, constraints) and confirm
   Supabase Auth redirect URLs include the production origin.
3. **Authenticated flows untested live** — no test account; verify manually
   after deploy: login, log add/edit/delete, Adjust day (OT/leave), break
   edit, Weekly, export, photo upload, sign-out.

## Quality assessment
Core logic is now unit-tested and the known calculation/validation bugs are
fixed; the app builds clean and degrades gracefully on missing config.
Remaining risk concentrates in (a) the team-access model, (b) untested
live Supabase behaviour, and (c) dependency age with no CI. Recommended next:
merge this QA branch after preview check, run schema.sql, manual smoke of
the flows above, then schedule the team-membership migration and a
dependency/CI pass.
