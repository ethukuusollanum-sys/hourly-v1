# Test Strategy

## Executed
1. **Baseline**: install, production build, ESLint, bundle sizes, npm audit attempt.
2. **Static audit**: every page/component/hook/context/helper read; two
   independent read-only audit passes (pages; components/hooks) cross-checked
   against committed HEAD.
3. **Logic reproduction**: suspected calculation bugs reproduced with Node
   scripts against the real helper/summary modules before fixing.
4. **Automated unit tests** (new, zero dependencies): `node:test` +
   `node:assert` in `client/tests/*.test.js`, run via `npm test`
   (`node --test tests/*.test.js`; the `tests/` directory form fails on
   Node 24 in this environment, hence the glob). Pure logic only:
   slots/breaks/segments/overlap/suggested-start, `getDaySchedule`
   (overtime/late/holiday/leave/dayoff/working-days/invalid), duration/date
   helpers, local summary stats + text.
5. **Runtime smoke**: production build served with `vite preview` using dummy
   `VITE_SUPABASE_*`; curl `/`, `/manifest.json`, `/sw.js`, icon — all 200,
   asset refs present. Placeholder Supabase client construction verified in Node.
6. **Regression**: `npm test`, lint, build re-run after all fixes.

## Blocked / not executed (honest list)
- **Authenticated E2E**: BLOCKED — no test Supabase project/account; production
  data/credentials must not be used. Untested live flows: sign-up/verify,
  login, onboarding save, log CRUD against DB, break-sync writes, team view
  with real teammates, photo upload, export download, reminders, password reset.
- **Browser/responsive rendering**: not executed (no browser in this
  environment). Responsive audit is static CSS analysis only.
- **Cross-browser** (Chrome/Edge/Firefox/Safari): not executed.
- **npm audit / dependency CVEs**: registry policy blocked the endpoint.
- **Load/performance timing**: no browser; only bundle sizes measured.
- **Live DB schema**: cannot verify which migrations the production Supabase
  has applied (e.g. `work_start`); schema.sql changes require the owner to run them.

## Priority order followed
P0 crash/data-loss/security → P1 broken CRUD/calculations → P2 validation/
navigation/performance → P3 visual/usability. Fixes are minimal and preserve
the design system and business logic.
